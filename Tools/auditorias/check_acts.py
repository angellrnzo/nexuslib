import re
import os
# Rutas relativas desde Tools/auditorias/ hacia la raíz de NexusLib
nexus_root = os.path.join(os.path.dirname(__file__), '..', '..')

with open(os.path.join(nexus_root, 'index.html'), 'r', encoding='utf-8') as f:
    html = f.read()

# Extract all data-act values
act_matches = re.findall(r'data-act="([^"]+)"', html)
unique_acts = set(act_matches)
print(f'Unique data-act handlers: {len(unique_acts)}')
for act in sorted(unique_acts):
    print(f'  {act}')

# Now check JS files for these functions
js_files = [f for f in os.listdir(os.path.join(nexus_root, 'js')) if f.endswith('.js')]
all_js = ''
for jf in js_files:
    with open(os.path.join(nexus_root, 'js', jf), 'r', encoding='utf-8') as f:
        all_js += f.read()

# Find function definitions
func_defs = set(re.findall(r'function\s+(\w+)\s*\(', all_js))
# Also find arrow functions assigned to window or const
arrow_funcs = set(re.findall(r'(?:window\.|const\s+|var\s+|let\s+)(\w+)\s*=\s*(?:function|\(.*?\)\s*=>)', all_js))
# Also find method definitions in objects
method_defs = set(re.findall(r'(\w+):\s*function\s*\(', all_js))

all_funcs = func_defs | arrow_funcs | method_defs

print(f'\nTotal JS functions found: {len(all_funcs)}')

missing = []
for act in sorted(unique_acts):
    if act not in all_funcs:
        missing.append(act)

if missing:
    print(f'\nMissing functions: {missing}')
else:
    print('\nAll data-act handlers have corresponding JS functions')