"""Rebuild the bundled catalogue from public historical Parquet and PBEV PDFs.
Requires Python, duckdb and pdftotext. Runtime needs none of these.
Usage: python scripts/buildCatalog.py fichas.parquet folder_with_2024_2025_2026_pdfs
"""
import collections, hashlib, json, pathlib, re, subprocess, sys, unicodedata
import duckdb

OUT = pathlib.Path(__file__).resolve().parents[1] / "server/catalog/vehicles.json"
BASE = "https://www.gov.br/inmetro/pt-br/assuntos/regulamentacao/avaliacao-da-conformidade/programa-brasileiro-de-etiquetagem/tabelas-de-eficiencia-energetica/veiculos-automotivos-pbe-veicular"
PDFS = {2024:"pbe-veicular-2024-1.pdf",2025:"mascara-pbev-2025-mar-11.pdf",2026:"mascara-pbev-2026_19_jan-rev01.pdf"}
def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD',s or '') if not unicodedata.combining(c)).lower().strip()
def model(s):
    return re.sub(r'\s+', ' ', s.strip()).upper()
def brand(s):
    s=norm(model(s)).upper()
    return {"VW":"VOLKSWAGEN","GM":"CHEVROLET","MERCEDES BENZ":"MERCEDES-BENZ","LAND ROVER":"LAND ROVER"}.get(s,s)
def number(v, low, high):
    if v is None or not re.fullmatch(r'\d+(?:[.,]\d+)?',str(v).strip()): return None
    n=float(str(v).replace(',','.'))
    return n if low<=n<=high else None
def fuel_type(s):
    s=norm(s)
    if 'diesel' in s: return None if 'flex' in s or 'gasolina' in s else 'Diesel'
    if 'flex' in s or ('gasolina' in s and ('etanol' in s or 'alcool' in s)): return 'Flex'
    if 'gasolina' in s: return 'Gasolina'
    return None
def consumption(s, fuel):
    if not s: return None
    tag='diesel' if fuel=='Diesel' else 'gasolina'
    v=re.search(r'(\d+(?:[.,]\d+)?)\s*\('+tag+r'\)',norm(s))
    if v: return number(v.group(1),1,100)
    # A single unlabeled value cannot be assigned to gasoline in a flex car.
    return number(s,1,100) if fuel!='Flex' else None
def transmission(c,v):
    s=norm(c or v)
    if re.search(r'\bcvt\b',s): return 'CVT'
    if re.search(r'\b(aut|automatic[ao]|at|dct|dsg)\b',s): return 'Automática'
    if re.search(r'\b(manual|mec|mt)\b',s): return 'Manual'
    return c or ''
def compact(row):
    key='|'.join(str(v) for v in row[:9])
    return [hashlib.sha256(key.encode()).hexdigest()[:24],*row]
rows={}
def add(row):
    if row[0] and row[1] and row[3]:
        r=compact(row); rows[r[0]]=r
p=duckdb.connect()
q="""select id_versao,marca,modelo,ano_modelo,versao,combustivel,motorizacao,cambio,tanque_l,consumo_cidade_km_l,consumo_estrada_km_l,url from read_parquet(?) where tipo_veiculo='carro' and ano_modelo between 1900 and 2100"""
for i,b,m,y,v,f,motor,c,t,u,r,url in p.execute(q,[sys.argv[1]]).fetchall():
    ft=fuel_type(f)
    if not ft or not b or not m or not v or not url: continue
    # Do not trust a fuel field contradicting a dedicated alcohol-only version.
    if re.search(r"\b(?:etanol|alcool)\b",norm(v)) and not re.search(r"gasolina|flex",norm(v)): continue
    tank=number(t,5,200)
    urb,road=consumption(u,ft),consumption(r,ft)
    # id is derived from source record, not array position.
    add([brand(b),model(m),y,v,(motor+'.0' if motor and re.fullmatch(r'\d',motor) else motor or ''),ft,transmission(c,v),0,str(i),urb,road,tank,url])
for y,filename in PDFS.items():
    content=subprocess.check_output(['pdftotext','-layout',str(pathlib.Path(sys.argv[2])/f'{y}.pdf'),'-'],text=True)
    count=0
    for line in content.splitlines():
        a=re.split(r'\s{2,}',line.strip())
        if len(a)<(32 if y==2026 else 28) or len(a)>(33 if y==2026 else 28): continue
        if y==2026 and len(a)==32 and not (a[-1] in 'ABCDE' and a[-2] in 'ABCDE'): continue
        if a[5] not in ('Combustão','Híbrido','Hibrido','Plug-in','Híbrido Plug-in','Híbrido Plug-In') or a[9] not in ('F','G','D'): continue
        u,r=(21,22) if y==2026 else (19,20)
        urb,road=number(a[u],1,100),number(a[r],1,100)
        if urb is None or road is None: continue
        # PBEV edition is not a year-model; only explicit MY is treated as one.
        my=re.search(r'\bMY\s*(20\d{2}|\d{2})\b',a[3],re.I)
        yr=int(my.group(1)) if my else y
        if yr<100: yr+=2000
        add([brand(a[1]),model(a[2]),yr,a[3],a[4],{'F':'Flex','G':'Gasolina','D':'Diesel'}[a[9]],a[6],y,'MY' if my else 'REF',urb,road,None,f'{BASE}/{filename}/@@download/file'])
        count+=1
    print(y,count)
# Preserve the two previously curated Tiguan references from the official 2016 table.
for motor,trans,u,r in [('1.4-16V','DCT-6',10.1,11.6),('2.0-16V','A-6',7.0,8.6)]:
    add(['VOLKSWAGEN','TIGUAN',2016,'Motor '+motor,motor,'Gasolina',trans,2016,'REF',u,r,None,BASE+'/veiculos-leves-2016/@@download/file#page=34'])
# Values from the previous in-app PBEV edition, not present in the updated table.
for row in json.loads((pathlib.Path(__file__).parent/'legacyPbevReferences.json').read_text()):
    add(row)
out=sorted(rows.values(),key=lambda r:(r[1],r[2],-r[3],r[4],r[0]))
OUT.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('rows',len(out),'brands',len({r[1] for r in out}),'consumption pair',sum(r[10] is not None and r[11] is not None for r in out),'tank',sum(r[12] is not None for r in out),'both',sum(r[10] is not None and r[11] is not None and r[12] is not None for r in out))
print('years',min(r[3] for r in out),max(r[3] for r in out))
print(collections.Counter(r[6] for r in out))
