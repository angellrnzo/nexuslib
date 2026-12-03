#!/usr/bin/env python3
# Buscador rápido del frontend — uso: python search.py <patron>
# Busca en index.html, css/app.css y js/*.js con números de línea.
# Ejemplos:
#   python search.py stats-prof-btn
#   python search.py carousel-arrow
#   python search.py nexusPersonaDisplay

import sys
from pathlib import Path

ARCHIVOS = ['index.html', 'css/app.css'] + [f'js/{n}.js' for n in
    ['app', 'backup', 'boot', 'calendar', 'core', 'i18n', 'import', 'stats', 'tour', 'umami']]

def buscar(patron):
    patron_lower = patron.lower()
    resultados = []

    for rel in ARCHIVOS:
        ruta = Path(rel)
        if not ruta.exists():
            continue
        with open(ruta, 'r', encoding='utf-8') as f:
            for i, linea in enumerate(f, 1):
                if patron_lower in linea.lower():
                    resultados.append((rel, i, linea.rstrip()))

    if not resultados:
        print(f"No se encontró '{patron}'")
        return

    print(f"Coincidencias para '{patron}' ({len(resultados)}):\n")
    for archivo, i, linea in resultados:
        print(f"{archivo}:{i}: {linea}")

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Uso: python search.py <patron>")
        print("Ejemplo: python search.py stats-prof-btn")
        sys.exit(1)
    buscar(sys.argv[1])
