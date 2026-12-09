import os
import re
# Ruta relativa desde Tools/auditorias/ hacia la raíz de NexusLib
nexus_root = os.path.join(os.path.dirname(__file__), '..', 'NexusLib')

with open(os.path.join(nexus_root, 'js', 'i18n.js'), 'r', encoding='utf-8') as f:
    content = f.read()

with open(os.path.join(nexus_root, 'index.html'), 'r', encoding='utf-8') as f:
    html = f.read()

# Extract all data-i18n keys in HTML
i18n_keys = set(re.findall(r'data-i18n[^=]*=["\']([^"\']+)["\']', html))
print(f'data-i18n keys in HTML: {len(i18n_keys)}')

i18n_ph_keys = set(re.findall(r'data-i18n-ph=["\']([^"\']+)["\']', html))
print(f'data-i18n-ph keys in HTML: {len(i18n_ph_keys)}')

i18n_title_keys = set(re.findall(r'data-i18n-title=["\']([^"\']+)["\']', html))
print(f'data-i18n-title keys in HTML: {len(i18n_title_keys)}')

all_html_keys = i18n_keys | i18n_ph_keys | i18n_title_keys

# Extract i18n keys from JS
es_match = re.search(r'es:\s*(\{.*?\})\s*,\s*en:', content, re.DOTALL)
if es_match:
    es_str = es_match.group(1)
    js_keys = set(re.findall(r"'([^']+)'\s*:", es_str))

    missing = all_html_keys - js_keys
    if missing:
        print(f'Missing in i18n: {missing}')
    else:
        print('All HTML i18n keys found in JS')