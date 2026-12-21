import os,io,zipfile,base64,datetime,struct
from pathlib import Path
from hashlib import sha256
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization as ser
from cryptography.hazmat.primitives.asymmetric import rsa,padding
import activity,package
os.chdir(Path(__file__).resolve().parents[1])
def I(n):return struct.pack('<I',n)
def Q(n):return struct.pack('<Q',n)
def lp(b):return I(len(b))+b
def identity():
    folder=Path.home()/'.openshelf-test'
    folder.mkdir(mode=0o700,exist_ok=True)
    p=folder/'key.pem'
    if not p.exists():
        k=rsa.generate_private_key(public_exponent=65537,key_size=3072)
        with os.fdopen(os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'wb') as f:
            f.write(k.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption()))
    k=ser.load_pem_private_key(p.read_bytes(),None)
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'OpenShelf Test')])
    cert=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(k.public_key()).serial_number(1001).not_valid_before(datetime.datetime(2024,1,1)).not_valid_after(datetime.datetime(2050,1,1)).sign(k,hashes.SHA256())
    return k,cert.public_bytes(ser.Encoding.DER)
def sign(raw):
    k,cert=identity()
    e=len(raw)-22
    cd=struct.unpack_from('<I',raw,e+16)[0]
    chunks=[]
    for section in [raw[:cd],raw[cd:e],raw[e:]]:
        for i in range(0,len(section),1048576):
            chunks.append(sha256(b'\xa5'+lp(section[i:i+1048576])).digest())
    digest=sha256(b'\x5a'+I(len(chunks))+b''.join(chunks)).digest()
    alg=I(0x103)
    data=lp(lp(alg+lp(digest)))+lp(lp(cert))+lp(b'')
    sig=k.sign(data,padding.PKCS1v15(),hashes.SHA256())
    signer=lp(data)+lp(lp(alg+lp(sig)))+lp(k.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo))
    value=lp(lp(signer))
    pair=Q(4+len(value))+I(0x7109871a)+value
    size=Q(len(pair)+24)
    block=size+pair+size+b'APK Sig Block 42'
    return raw[:cd]+block+raw[cd:e+16]+I(cd+len(block))+raw[e+20:]
def build():
    assets=Path('assets')
    logo=(assets/'logo.png').read_bytes()
    html=(assets/'shell.html').read_text().replace('LOGO_DATA',base64.b64encode(logo).decode())
    for name in ['theme.css','sound.js','updater.js','store.js']:
        html=html.replace('/*'+name.split('.')[0].upper()+'*/',(assets/name).read_text())
    # Bundle the last good explore index so first-run/offline explore works;
    # the app refreshes it from the repository when it can.  Escape `</` so
    # a project description can never close the script element.
    index=Path('../explore-index.json')
    bundled=index.read_text().strip().replace('</','<\\/') if index.exists() else 'null'
    html=html.replace('/*EXPLORE_INDEX*/null',bundled)
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for name,data in [('AndroidManifest.xml',package.manifest()),('classes.dex',activity.build()),('resources.arsc',package.resources()),('res/drawable/logo.png',logo),('assets/index.html',html.encode())]:
            info=zipfile.ZipInfo(name)
            if name=='assets/index.html':info.compress_type=8
            delta=(-buf.tell()-30-len(name))%4
            if delta:info.extra=struct.pack('<HH',0xcafe,delta)+bytes(delta)
            z.writestr(info,data)
    path=Path('../Packages/OpenShelf-Android-1.1.2.apk')
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(sign(buf.getvalue()))
    print(path,path.stat().st_size)
if __name__=='__main__':build()
