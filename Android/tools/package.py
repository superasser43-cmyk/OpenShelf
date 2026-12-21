"""Build Android binary XML and a resource table for the launcher icon."""
from dex import I,H,pad
import xml.etree.ElementTree as ET
ANDROID='http://schemas.android.com/apk/res/android'
attrs={'label':1,'icon':2,'name':3,'exported':16,'versionCode':0x021b,'versionName':0x021c,
       'minSdkVersion':0x020c,'targetSdkVersion':0x0270,'allowBackup':0x0280,'usesCleartextTraffic':0x04ec}
def chunk(k,h,b):return H(k,8+len(h))+I(8+len(h)+len(b))+h+b
def pool(ss):
    a=b'';offset=b''
    for s in ss:
        offset+=I(len(a));a+=H(len(s))+s.encode('utf-16le')+H(0)
    return chunk(1,I(len(ss),0,0,28+len(offset),0),offset+pad(a))
def manifest():
    root=ET.parse('AndroidManifest.xml').getroot()
    ss=sorted(attrs,key=attrs.get)
    ids=b''.join(I(0x01010000+attrs[s]) for s in ss)
    def idx(s):
        if s is None:return 0xffffffff
        if s not in ss:ss.append(s)
        return ss.index(s)
    prefix=idx('android');uri=idx(ANDROID)
    def node(k,data):return chunk(k,I(1,0xffffffff),data)
    def visit(el):
        body=b''
        for name,v in sorted(el.attrib.items(),key=lambda x:attrs.get(x[0].split('}')[-1],9999)):
            a=name.split('}')[-1]
            t=3;value=idx(v);raw=value
            if v.startswith('@'):t=1;value=0x7f010000
            elif v in ('true','false'):t=18;value=0xffffffff if v=='true' else 0
            elif a in ('versionCode','minSdkVersion','targetSdkVersion'):t=16;value=int(v)
            body+=I(uri if name.startswith('{') else 0xffffffff,idx(a),raw,8+(t<<24),value)
        tag=I(0xffffffff,idx(el.tag))
        return node(0x102,tag+H(20,20,len(el.attrib),0,0,0)+body)+b''.join(visit(e) for e in el)+node(0x103,tag)
    content=visit(root)
    return chunk(3,b'',pool(ss)+chunk(0x180,b'',ids)+node(0x100,I(prefix,uri))+content+node(0x101,I(prefix,uri)))
def resources():
    types=pool(['drawable']);keys=pool(['logo'])
    head=I(127)+'app.openshelf'.encode('utf-16le').ljust(256,b'\0')+I(288,1,288+len(types),1,0)
    spec=chunk(0x202,I(1,1),I(0x40000000))
    config=I(64)+bytes(10)+H(65535)+bytes(48)
    entry=H(8,0)+I(0,0x03000008,0)
    typ=chunk(0x201,I(1,1,20+len(config)+4)+config,I(0)+entry)
    return chunk(2,I(1),pool(['res/drawable/logo.png'])+chunk(0x200,head,types+keys+spec+typ))

