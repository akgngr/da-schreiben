# SPDX-License-Identifier: GPL-2.0-or-later
# 2026-12-12: extract and deduplicate translations from Ferheng/FreeDict 0.2.2
import gzip, json, xml.etree.ElementTree as ET
from pathlib import Path
root = Path(__file__).parent
terms = {}
with gzip.open(root/'deu-tur.tei.gz') as source:
    for _, entry in ET.iterparse(source):
        if not entry.tag.endswith('}entry'):
            continue
        key = entry.findtext('.//{*}orth', '').strip().lower()
        for quote in entry.findall('.//{*}quote'):
            value = ''.join(quote.itertext()).strip()
            if key and value and value not in terms.setdefault(key, []):
                terms[key].append(value)
        entry.clear()
for key, preferred in [('schreiben','yazmak'),('heute','bugün')]:
    terms[key].sort(key=lambda s: s!=preferred)
(root/'terms.json').write_text(json.dumps(terms,ensure_ascii=False,sort_keys=True,indent=1))
print(len(terms), terms['schreiben'], terms['heute'])
