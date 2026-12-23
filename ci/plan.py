"""Select current channels or discover every supported stable/ESR point release."""
import os, json, re
from thunderbird import ROOT, CHANNELS, fetch, Path
def plan(scope):
    if scope == "archive":
        spec=json.loads(Path("extension/manifest.json").read_text())["browser_specific_settings"]["gecko"]
        lo,hi=[int(spec[k].split('.')[0]) for k in ('strict_min_version','strict_max_version')]
        versions=set(re.findall(r'>(\d+\.\d+(?:\.\d+)?(?:esr)?)/<',fetch(ROOT+'/releases/')))
        builds=sorted(x for x in versions if lo<=int(x.split('.')[0])<=hi)
        if set(range(lo,hi+1))!={int(x.split('.')[0]) for x in builds}:
            raise ValueError("Missing major versions in Mozilla archive")
        return builds
    if scope in CHANNELS:return [scope]
    return list(CHANNELS)
if __name__=='__main__':
    builds=plan(os.getenv('SCOPE','channels'))
    print(len(builds),builds)
    if 'GITHUB_OUTPUT' in os.environ:
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:print("builds="+json.dumps(builds),file=f)
