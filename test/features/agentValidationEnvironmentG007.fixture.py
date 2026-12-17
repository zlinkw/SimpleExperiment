import hashlib
import json
import os
from pathlib import Path
import re
import sys

source = (Path(__file__).parents[2] / 'src/clusterAgentRuntime.legacy.ts').read_text(encoding='utf-8')
start = source.index('def plan_structural_validation_key(')
end = source.index('\ndef plan_preflight_project_path(', start)
namespace = dict(os=os, sys=sys, re=re, json=json, hashlib=hashlib,
                 simple_runtime_env=lambda env: env,
                 simple_runtime_python=lambda env: (_ for _ in ()).throw(RuntimeError('stale task environment')),
                 code_sync_proof_document=lambda root: {'proofs': {'proof': {'files': [{'path': 'plan.yaml'}]}}},
                 verify_code_sync_proof_record=lambda root, proof, identity: None,
                 safe_project_path=lambda root, plan: os.path.join(root, plan),
                 code_sync_proof_runtime_generation=lambda: 'generation')
exec(source[start:end], namespace)
key = namespace['plan_structural_validation_key'](os.path.dirname(__file__), __file__, 'plan.yaml', 'results',
    {'structuralValidationKey': 'a' * 64, 'validationCodeProof': {'codeSyncProofId': 'proof'}},
    {'SIMPLE_EXPERIMENT_CONDA_ENV': 'zlk'})
assert re.fullmatch(r'[a-f0-9]{64}', key), key
