import os
import re
# Ruta relativa desde Tools/auditorias/ hacia la raíz de NexusLib
nexus_root = os.path.join(os.path.dirname(__file__), '..', '..')

with open(os.path.join(nexus_root, 'js', 'i18n.js'), 'r', encoding='utf-8') as f:
    content = f.read()

# Extract ES and EN objects
es_match = re.search(r'es:\s*(\{.*?\})\s*,\s*en:', content, re.DOTALL)
en_match = re.search(r'en:\s*(\{.*?\})\s*\}', content, re.DOTALL)

if es_match and en_match:
    es_str = es_match.group(1)
    en_str = en_match.group(1)

    # Count keys (simple approach - count quoted keys)
    es_keys = len(re.findall(r"'([^']+)'\s*:", es_str))
    en_keys = len(re.findall(r"'([^']+)'\s*:", en_str))

    print(f'ES keys: {es_keys}')
    print(f'EN keys: {en_keys}')
    print(f'Parity: {es_keys == en_keys}')
else:
    print('Could not extract objects')