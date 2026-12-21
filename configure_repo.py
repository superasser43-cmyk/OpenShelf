"""Pin the public GitHub update source in both launchers before packaging."""
import re,sys
from pathlib import Path
if len(sys.argv)!=2:raise SystemExit('python3 configure_repo.py OWNER/OpenShelf')
repo=sys.argv[1].strip().removeprefix('https://github.com/').rstrip('/').removesuffix('.git')
if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,38}/[a-z0-9_-][\w.-]{0,99}',repo,re.I|re.ASCII):
    raise SystemExit('Invalid repository')
root=Path(__file__).resolve().parent
for src in ['Ubuntu/updater.js','Android/assets/updater.js']:
    file=root/src
    code,n=re.subn("const pinned='[^']*'",f"const pinned='{repo}'",file.read_text())
    if n!=1:raise SystemExit('Unexpected source file '+src)
    file.write_text(code)
print('Pinned',repo,'in source. Rebuild both packages.')
