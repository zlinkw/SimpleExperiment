const test=require('node:test'),assert=require('node:assert/strict');
require('../_helpers/registerTsRequire');
const {sftpFileIndexQuery}=require('../../src/features/ProjectFileIndex.ts');

test('declared artifact exclusions bypass the unfiltered file index',()=>{
 const request={inventoryPurpose:'declared-artifacts',scopePaths:['work_dirs/job']};
 assert.ok(sftpFileIndexQuery('sync.projectInventory',request));
 assert.equal(sftpFileIndexQuery('sync.projectInventory',{...request,excludedPaths:['work_dirs/job/private']}),undefined);
 assert.ok(sftpFileIndexQuery('sync.projectInventory',{...request,excludedPaths:[]}));
});
