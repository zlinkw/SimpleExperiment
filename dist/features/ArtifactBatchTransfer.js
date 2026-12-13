"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transferPreparedArtifacts = transferPreparedArtifacts;
const JobArtifactSyncIdentity_1 = require("./JobArtifactSyncIdentity");
const UiCommandCancelled_1 = require("../core/UiCommandCancelled");
// A shared path binds all of its contributors, including transitive overlaps.
function independentCopies(rows) {
    const owners = new Map(), members = new Map();
    for (const row of rows) {
        const peers = members.get(row.index) || [];
        peers.push(row);
        members.set(row.index, peers);
        for (const file of row.request.paths) {
            const list = owners.get(file) || [];
            list.push(row);
            owners.set(file, list);
        }
    }
    const remaining = new Set(rows), parts = [];
    for (const row of rows) {
        if (!remaining.delete(row))
            continue;
        const part = [row];
        const include = (peer) => { if (remaining.delete(peer))
            part.push(peer); };
        for (const current of part) {
            members.get(current.index)?.forEach(include);
            members.delete(current.index);
            for (const file of current.request.paths) {
                owners.get(file)?.forEach(include);
                owners.delete(file);
            }
        }
        parts.push(part);
    }
    return parts;
}
/** Prepare stays per job. Only compatible source/destination transports are combined. */
async function transferPreparedArtifacts(prepared) {
    const results = prepared.map(row => ({ completed: [], errors: [...(row.initialErrors || [])], files: row.files, foreignOnly: row.foreignOnly,
        ...(row.initialErrors?.length ? { failure: Error(row.initialErrors.join("；")) } : {}) }));
    const blocked = new Set();
    const fail = (index, error, independentDestination = false) => {
        const text = String(error?.message || error);
        if (!results[index].errors.includes(text))
            results[index].errors.push(text);
        if (error instanceof UiCommandCancelled_1.UiCommandCancelled || error?.code === "REQUEST_REPLACED" || error?.stageBlock || error?.apiData?.stageBlock)
            results[index].failure = error;
        else
            results[index].failure ||= error;
        if (!independentDestination)
            blocked.add(index);
    };
    const groups = new Map();
    try {
        // Different source Workers may contribute to different transport groups. Detect
        // conflicting frozen versions before either group can overwrite the other.
        const owners = new Map();
        for (const [index, row] of prepared.entries())
            for (const [file, value] of Object.entries(row.files)) {
                const hash = value.toLowerCase(), prior = owners.get(file);
                if (!prior)
                    owners.set(file, { hash, indexes: [index], conflict: false });
                else {
                    prior.conflict ||= prior.hash !== hash;
                    if (prior.conflict)
                        for (const owner of [...prior.indexes, index])
                            fail(owner, Error("ARTIFACT_BATCH_PATH_CONFLICT: 不同任务的产物版本冲突，未同步：" + file));
                    prior.indexes.push(index);
                }
            }
        for (const [index, row] of prepared.entries()) {
            if (blocked.has(index))
                continue;
            try {
                await row.assertCurrent();
            }
            catch (error) {
                fail(index, error);
                continue;
            }
            for (const request of row.requests) {
                const key = JSON.stringify([request.source, request.destination]);
                const group = groups.get(key);
                if (group)
                    group.push({ index, request });
                else
                    groups.set(key, [{ index, request }]);
            }
        }
        for (const group of groups.values()) {
            try {
                (0, JobArtifactSyncIdentity_1.jobArtifactBatchIdentity)([...new Set(group.map(row => row.index))].map(index => prepared[index].member));
            }
            catch (error) {
                for (const row of group)
                    fail(row.index, error);
                continue;
            }
            const paths = [...new Set(group.flatMap(row => row.request.paths))].sort();
            for (let offset = 0; offset < paths.length; offset += 500) {
                const chunk = paths.slice(offset, offset + 500), valid = [];
                for (const row of group)
                    if (!blocked.has(row.index)) {
                        const selected = row.request.paths.filter(file => chunk.includes(file));
                        if (!selected.length)
                            continue;
                        try {
                            await prepared[row.index].assertCurrent();
                            await row.request.guard(selected);
                            valid.push(row);
                        }
                        catch (error) {
                            fail(row.index, error, !error?.artifactContextChanged && error?.code === "PROJECT_REMOTE_BINDING_CONFLICT");
                        }
                    }
                const send = async (active, members, combined) => {
                    const batch = chunk.filter(file => active.some(row => row.request.paths.includes(file)));
                    if (!batch.length)
                        return;
                    // Keep the transport's member identity stable across chunks while
                    // guarding only jobs that contribute paths to this chunk.
                    const indexes = [...new Set(members.filter(row => !blocked.has(row.index)).map(row => row.index))];
                    try {
                        const identity = (0, JobArtifactSyncIdentity_1.jobArtifactBatchIdentity)(indexes.map(index => prepared[index].member));
                        const expectedSourceHashes = Object.fromEntries(batch.map(file => {
                            const owner = active.find(row => row.request.paths.includes(file));
                            return [file, prepared[owner.index].files[file].toLowerCase()];
                        }));
                        const assertCurrentSync = () => { for (const row of active)
                            prepared[row.index].assertCurrentSync(); };
                        const beforeSend = async () => {
                            for (const row of active) {
                                await prepared[row.index].assertCurrent();
                                await row.request.guard(row.request.paths.filter(file => batch.includes(file)));
                            }
                        };
                        try {
                            await active[0].request.transfer(batch, identity, indexes.length, expectedSourceHashes, assertCurrentSync, beforeSend);
                        }
                        catch (error) {
                            // Only an explicit refusal before launch permits smaller transfers.
                            // Never infer this from the message, a lost reply, or an inventory error.
                            if (combined && active.length > 1 && error?.sftpNotStarted === true
                                && error.sftpBlockedOperationId && error.sftpBlockedInstanceId
                                && !(error instanceof UiCommandCancelled_1.UiCommandCancelled) && !error.artifactContextChanged
                                && !error.code && !error.stageBlock && !error.apiData?.stageBlock) {
                                const parts = independentCopies(active);
                                if (parts.length > 1) {
                                    for (const part of parts)
                                        await send(part, part, false);
                                    return;
                                }
                            }
                            throw error;
                        }
                        const checked = await active[0].request.inventory(batch);
                        for (const row of active)
                            for (const file of batch.filter(file => row.request.paths.includes(file))) {
                                if (checked[file]?.sha256?.toLowerCase() !== prepared[row.index].files[file]?.toLowerCase())
                                    fail(row.index, Error("文件内容与本次最新产物不符：" + file), true);
                                else
                                    results[row.index].completed.push(file);
                            }
                    }
                    catch (error) {
                        const globalFailure = error instanceof UiCommandCancelled_1.UiCommandCancelled || error?.artifactContextChanged
                            || ["ARTIFACT_SOURCE_CHANGED", "ARTIFACT_SOURCE_IDENTITY_CHANGED", "ARTIFACT_SOURCE_UNVERIFIED", "REQUEST_REPLACED"].includes(error?.code);
                        for (const row of active)
                            fail(row.index, error, !globalFailure);
                    }
                };
                await send(valid, group, true);
            }
        }
        for (const [index, row] of prepared.entries())
            try {
                await row.assertCurrent();
            }
            catch (error) {
                fail(index, error);
            }
        return results;
    }
    finally {
        for (const row of prepared)
            row.release();
    }
}
