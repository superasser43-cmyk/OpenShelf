from pathlib import Path
from struct import unpack_from,pack
import hashlib,zlib,zipfile,io
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding
apk=Path('../Packages/OpenShelf-Android-1.1.2.apk')
raw=apk.read_bytes()
cd=unpack_from('<I',raw,len(raw)-6)[0]
assert raw[cd-16:cd]==b'APK Sig Block 42'
size=unpack_from('<Q',raw,cd-24)[0]
start=cd-size-8
assert unpack_from('<QQI',raw,start)==(size,size-32,0x7109871a)
def read(stream):
    length=int.from_bytes(stream.read(4),'little')
    b=stream.read(length)
    assert len(b)==length and length
    return b
def inner(data):return read(io.BytesIO(data))
s=io.BytesIO(inner(inner(raw[start+20:cd-24])))
data=read(s)
sig=inner(read(s))
pub=read(s)
b=io.BytesIO(data)
dg=inner(read(b))
cert=x509.load_der_x509_certificate(inner(read(b)))
assert cert.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)==pub
assert dg[:4]==sig[:4]==pack('<I',259)
cert.public_key().verify(inner(sig[4:]),data,padding.PKCS1v15(),hashes.SHA256())
hashes_list=[]
for piece in (raw[:start],raw[cd:-22],raw[-22:-6]+pack('<I',start)+raw[-2:]):
    f=io.BytesIO(piece)
    while part:=f.read(1<<20):
        hashes_list.append(hashlib.sha256(pack('<BI',165,len(part))+part).digest())
assert inner(dg[4:])==hashlib.sha256(pack('<BI',90,len(hashes_list))+b''.join(hashes_list)).digest()
with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None
    r=z.getinfo('resources.arsc')
    assert r.compress_type==0 and (r.header_offset+30+len(r.filename)+len(r.extra))%4==0
    dex=z.read('classes.dex')
    assert dex[12:32]==hashlib.sha1(dex[32:]).digest()
    assert unpack_from('<I',dex,8)[0]==zlib.adler32(dex[12:])
    assert unpack_from('<I',dex,32)[0]==len(dex)
    for name in ('store.js','updater.js','sound.js','theme.css'):
        assert Path('assets',name).read_bytes() in z.read('assets/index.html')
print('Signature, content digest, ZIP, DEX checksums, resources alignment and UI assets OK')
