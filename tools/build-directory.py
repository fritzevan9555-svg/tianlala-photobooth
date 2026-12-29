"""Recreate the offline, factual device-name index. Run with --fetch to refresh public sources."""
import collections
import json
import re
import subprocess
import sys
from pathlib import Path

base = Path(__file__).resolve().parents[1]
cache = base / '.build' / 'devices'
cache.mkdir(parents=True, exist_ok=True)
sources = {
    'uvc': 'https://www.ideasonboard.org/uvc/',
    'teams': 'https://learn.microsoft.com/en-us/microsoftteams/devices/usb-devices',
    'elgato': 'https://www.elgato.com/eu/en/s/cam-link-camera-check',
    'guten': 'https://gimp-print.sourceforge.io/p_Supported_Printers.php',
    'mopria': 'https://mopria.org/certified-products',
    'emeet': 'https://emeet.com/collections/webcam',
    'logi': 'https://www.logitech.com/en-us/products/webcams.html',
    'insta': 'https://www.insta360.com/download',
    'epson': 'https://www.epson.co.id/home-and-home-office-printers',
}
regions = ['as', 'us', 'eu', 'la', 'oc', 'ca', 'cn', 'jp']
for area in regions:
    sources['cn'+area] = 'https://ij.manual.canon/ij/webmanual/WebPortal/PTL/ptl-model.html?area='+area+'&lng=en&type=setup'

def read(source):
    path = cache / (('canon' if source == 'cnas' else source) + '.html')
    if '--fetch' in sys.argv:
        subprocess.run(['curl.exe','--fail','--silent','--show-error','--location','--max-time','45',sources[source],'-o',path],check=True)
    return path.read_text('utf-8',errors='ignore')

groups = collections.defaultdict(list)
seen = set()
def add(kind,source,brand,model):
    model = ' '.join(model.split())
    short = re.sub(r'^(PIXMA|PIXUS|MAXIFY|SELPHY) ', '', model).lower()
    key = re.sub(r'[^a-z0-9]','',short.removesuffix(' series'))
    if not key or (brand,key) in seen:
        return
    seen.add((brand,key))
    groups[(kind,source,brand)].append(model)

# Direct webcam models and regional variants. No USB IDs or machine-specific information.
for source,brand,names in [
    ('emeet','EMEET','SmartCam S600|SmartCam S800|SmartCam C960 4K|SmartCam C960 2K|SmartCam C960|SmartCam C950'),
    ('insta','Insta360','Link|Link 2|Link 2C|Link 2 Pro|Link 2C Pro'),
    ('logi','Logitech','C922 Pro Stream|C925e|C930e|StreamCam'),
    ('teams','Logitech','Brio 4K|MX Brio 700|MX Brio 705|Brio 300|Brio 301|Brio 305|Brio 500|Brio 501|Brio 505|C920e'),
    ('teams','Dell','WB526|WB726|UltraSharp WB7022'),
    ('teams','HP','960|965|620|625|430|435'),
    ('teams','Microsoft','Modern Webcam'), ('teams','Poly','Studio P5'), ('teams','Yealink','UVC20'),
    ('teams','Lenovo','ThinkVision MC60|4K Pro Webcam')
]:
    for name in names.split('|'):
        add('webcam',source,brand,name)

for row in re.findall(r'<tr>(.*?)</tr>',read('uvc'),re.S):
    fields = re.findall(r'<td[^>]*>(.*?)</td>',row,re.S)
    if len(fields)<4 or 'src="ok.' not in fields[3]: continue
    brand,_,name = fields[1].partition(' ')
    if brand in ['Logitech','Microsoft','Creative','Hercules','Genius','Philips','Trust'] and '<' not in name and '(' not in name and not name.endswith('/'):
        add('webcam','uvc',brand,name)

el = read('elgato')
for m in re.finditer('{"title":"Camera Check / Cameras / ',el):
    record = json.JSONDecoder().raw_decode(el[m.start():])[0]
    if record.get('compatibility')!='Full' or record.get('clean_HDMI_human_readable')!='Yes': continue
    brand = record['title'].split(' / ')[2]
    name = record['model']
    # Exclude aliases and existing direct USB/utility records, keep the clearer setup path.
    if brand=='Canon' and (name.startswith('EOS') and name!='EOS R5 C' or name=='G5 X Mark II'): continue
    if brand=='Nikon' and name!='COOLPIX P950': continue
    if brand=='Sony' and (name.lower().startswith(('a','sony ')) and name!='a6000'): continue
    if name=='T-X3': continue
    for model in (['HC-X1500','HC-X2000'] if name=='X1500/X2000' else [name]):
        add('hdmi','elgato',brand,model)

# The source supplies model identifiers only. Do not infer Windows compatibility from another OS.
for name in ['L8050','L18050']:
    add('photo','epson','Epson',name)
for area in regions:
    source='cn'+area
    for model in re.findall(r'<a class="model_link"[^>]*>([^<]+)</a>',read(source)):
        if re.fullmatch(r'(?:TS|G|GX|MG|TR|MB|E|iX|iP|iB|XK|MX|PRO-)\d{2,5}[a-zA-Z]*',model):
            if model.startswith('PRO-') and int(re.search(r'\d+',model)[0])>1100: continue
            add('ink',source,'Canon',model)

models = json.loads('['+max(read('mopria').splitlines(),key=len).strip().rstrip(',')+']')
for model in models:
    name = re.sub(r'^(?:Canon )?(?:(?:PIXMA|PIXUS|MAXIFY) )?', '',model)
    if model.startswith(('Canon ','PIXMA ','PIXUS ','MAXIFY ')) and re.fullmatch(r'(?:TS|G|GX|MG|TR|MB|E|iX|iP|iB|XK|MX|PRO-)\d{2,5}[a-zA-Z]*',name):
        add('ink','mopria','Canon',name)
    elif re.fullmatch(r'(?:ET-|L|XP-|WF-C?|EP-[CM]?|EW-M?)\d{2,5}[a-zA-Z]*',model) and not re.match(r'L\d+\D',model):
        add('ink','mopria','Epson',model)
    elif re.fullmatch(r'(?:DCP|MFC|HL)-[JT][A-Z]?\d+[A-Z]*',model):
        add('ink','mopria','Brother',model)
    elif re.match(r'^HP (DeskJet|ENVY|Photosmart|OfficeJet|Smart Tank|Ink Tank)',model,re.I):
        match=re.match(r'(.+?\b[A-Z]?\d{3,5}[a-zA-Z]*)(?: |$)',model[3:])
        if match:
            name = re.sub('officejet','OfficeJet',re.sub('deskjet','DeskJet',match[1],flags=re.I),flags=re.I)
            add('ink','mopria','HP',name)

for model in re.findall(r'<tr><td>([^<]+)</td>',read('guten')):
    brand,_,name=model.partition(' ')
    if brand=='Canon':
        if name.startswith('SELPHY ') and name not in ['SELPHY CP1000','SELPHY CP1200','SELPHY CP1300','SELPHY CP1500']:
            add('photo','guten',brand,name)
        elif re.match(r'^(?:PIXUS |PIXMA |MAXIFY |iP|iX|M[GBPX]|E\d|Pro|TS|G\d)',name) and 'series' not in name:
            add('ink','guten',brand,name)
    if brand=='Dai':
        name=name.replace('Nippon Printing ','')
        if name in ['DS620','DS820','SL10','SL20','DS480','DS680']: add('photo','guten','DNP',name)
    if brand in ['HiTi','Sinfonia','Fujifilm','Olympus'] or (brand=='Mitsubishi' and name.startswith('CP-')) or (brand=='Citizen' and name not in ['CZ-01','CY-02','CX-02','CX-02S','CX-02W','ProJet II']) or (brand=='Sony' and name.startswith(('UP-DR','UP-CR','DPP-','UP-CX')) and 'MD' not in name) or (brand=='Kodak' and name.isdigit()):
        add('photo','guten',brand,name)
    if brand=='Epson':
        if name.startswith(('Stylus ','PictureMate ','Artisan ','PM ','PX ','WorkForce ','ME ','EP ','E ','Expression ')) and not name.startswith('Stylus Pro'):
            match=re.search(r'(?:ET|XP|WF)-\d+',name)
            if match: name=match[0]
            add('ink','guten',brand,name)
    if brand=='HP' and name.startswith(('PhotoSmart ','OfficeJet ','PSC ','DeskJet ')) and re.search(r'\d',name):
        if name.startswith('DeskJet ') and not re.search(r'\d[Cc]',name): continue
        add('ink','guten',brand,name)

print('Additional references:',len(seen))
print(collections.Counter(k for (k,s,b),names in groups.items() for n in names))
print(collections.Counter(b for b,k in seen))
assert len(seen)>=3000
data={'sources':sources,'groups':[[kind,source,brand,sorted(names)] for (kind,source,brand),names in groups.items()]}
(base/'src'/'device-data.json').write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n','utf-8')
