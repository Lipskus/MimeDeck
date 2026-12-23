"""Offline release checks. Not the ATN validator."""
import zipfile,json,hashlib,subprocess,tempfile,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
from package_info import MANIFEST, VERSION, XPI as dist
with tempfile.TemporaryDirectory() as d:
 target=Path(d)/'rebuilt.xpi'
 subprocess.run([sys.executable,str(root/'build.py'),'--output',str(target)],check=True)
 assert dist.read_bytes()==target.read_bytes()
with zipfile.ZipFile(dist) as z:
 assert not z.testzip()
 names=z.namelist()
 assert len(set(names))==len(names)
 manifest=json.loads(z.read('manifest.json'))
 assert manifest==MANIFEST and manifest['name']=='MimeDeck'
 assert re.fullmatch(r'(?:0|[1-9][0-9]*)(?:[.](?:0|[1-9][0-9]*)){2}',VERSION)
 assert set(manifest['permissions'])=={'storage','alarms','notifications'}
 assert manifest['optional_permissions']==['https://*/*']
 assert manifest['browser_specific_settings']['gecko']['id']=='smime-certificate-sync@sailman.eu'
 assert re.fullmatch(r'[1-9][0-9]*[.][*]',manifest['browser_specific_settings']['gecko']['strict_max_version'])
 exp=manifest['experiment_apis']['smimeNative']
 for entry in [*manifest['background']['scripts'],*manifest['icons'].values(),manifest['browser_action']['default_popup'],manifest['options_ui']['page'],exp['schema'],exp['parent']['script']]:
  assert entry in names,entry
 for name in names:
  assert '..' not in Path(name).parts and not name.startswith('/')
  assert Path(name).suffix in {'.js','.css','.html','.svg','.png','.txt','.json'},name
  data=z.read(name)
  assert b'PRIVATE KEY-----' not in data and b'lab-secret-095' not in data
  if name.endswith('.json'):json.loads(data)
  if name.endswith('.html'):
   assert not re.search(rb'<script[^>]+src=["\x27](?:https?:|//)',data,re.I)
  if name.endswith('.js'):
   subprocess.run(['node','--check',str(root/'extension'/name)],check=True)
print('PASS package',len(names),'files',hashlib.sha256(dist.read_bytes()).hexdigest())
