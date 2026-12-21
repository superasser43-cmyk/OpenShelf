"""Small DEX emitter for the two OpenShelf Android classes. Registers 0..15."""
from struct import pack
import hashlib,zlib
def I(*x):return pack('<'+'I'*len(x),*x)
def H(*x):return pack('<'+'H'*len(x),*x)
def leb(i):return bytes([(i&127)|128])+leb(i>>7) if i>127 else bytes([i])
def pad(b):return b+b'\0'*(-len(b)%4)
def short(t):return 'L' if t.startswith(('L','[')) else t
class Code:
    def __init__(self,reg,ins):
        self.reg,self.ins=reg,ins
        self.ops=[];self.labels={};self.fix=[]
    def op(self,*x):self.ops.extend(x)
    def branch(self,op,r,label):
        self.fix.append((len(self.ops),label));self.op(op|(r<<8),0)
    def label(self,l):self.labels[l]=len(self.ops)
    def const(self,r,n):self.op(0x13+r*256,n&65535)
    def string(self,r,t):self.op(0x1a+r*256,('s',t))
    def new(self,r,t):self.op(0x22+r*256,('t',t))
    def cast(self,r,t):self.op(0x1f+r*256,('t',t))
    def call(self,op,cls,name,ret,args,regs,out=None):
        assert len(regs)<=5 and len(regs)==len(args)+(op!='static')
        a,b,c,d,e=list(regs)+[0]*(5-len(regs))
        self.op({'call':0x6e,'super':0x6f,'init':0x70,'static':0x71}[op]+(len(regs)<<12)+(e<<8),
                ('m',(cls,name,(ret,tuple(args)))),a+16*b+256*c+4096*d)
        if out is not None:self.op((0x0c if short(ret)=='L' else 0x0a)+out*256)
def emit(classes):
    strings=set();types=set();methods=set()
    for cls,(parent,defs) in classes.items():
        types.update([cls,parent])
        for m,code in defs.items():
            methods.add(m)
            for x in code.ops:
                if isinstance(x,tuple):{'s':strings,'t':types,'m':methods}[x[0]].add(x[1])
    protos=set()
    for cls,n,(ret,args) in methods:
        strings.update([n,short(ret)+''.join(map(short,args))]);types.update([cls,ret,*args]);protos.add((ret,args))
    T=sorted(types);S=sorted(strings|types);P=sorted(protos);M=sorted(methods)
    C=sorted(classes)
    start=112+len(S)*4+len(T)*4+len(P)*12+len(M)*8+len(C)*32
    data=bytearray();sections=[]
    def add(b,aligned=False):
        if aligned:data.extend(b'\0'*(-len(data)%4))
        pos=start+len(data);data.extend(b);return pos
    def sec(kind,count,offset):
        if count:sections.append((kind,count,offset))
    ss=b''.join(I(add(leb(len(s))+s.encode('ascii')+b'\0')) for s in S)
    sec(0x2002,len(S),start)
    lists={a:add(pad(I(len(a))+H(*(T.index(x) for x in a))),True) for a in sorted(set(a for r,a in P if a))}
    sec(0x1001,len(lists),min(lists.values()))
    tt=b''.join(I(S.index(t)) for t in T)
    pp=b''.join(I(S.index(short(r)+''.join(map(short,a))),T.index(r),lists.get(a,0)) for r,a in P)
    mm=b''.join(H(T.index(c),P.index(p))+I(S.index(n)) for c,n,p in M)
    offsets={}
    for cls in C:
        for m,code in classes[cls][1].items():
            for i,l in code.fix:code.ops[i+1]=(code.labels[l]-i)&65535
            ops=[x if type(x)==int else {'s':S,'m':M,'t':T}[x[0]].index(x[1]) for x in code.ops]
            offsets[m]=add(H(code.reg,code.ins,6,0)+I(0,len(ops))+H(*ops),True)
    sec(0x2001,len(offsets),min(offsets.values()))
    cc=b'';co=[]
    for cls in C:
        parent,defs=classes[cls]
        direct=sorted(m for m in defs if m[1]=='<init>')
        virt=sorted(m for m in defs if m not in direct)
        body=b'\0\0'+leb(len(direct))+leb(len(virt))
        for group,flag in [(direct,65537),(virt,1)]:
            prev=0
            for m in group:
                idx=M.index(m);body+=leb(idx-prev)+leb(flag)+leb(offsets[m]);prev=idx
        off=add(body);co.append(off)
        cc+=I(T.index(cls),1,T.index(parent),0,0xffffffff,0,off,0)
    sec(0x2000,len(C),co[0])
    header=b'';off=112
    sec(0,1,0)
    for kind,count,table in [(1,len(S),ss),(2,len(T),tt),(3,len(P),pp),(4,0,b''),(5,len(M),mm),(6,len(C),cc)]:
        sec(kind,count,off);header+=I(count,off if count else 0);off+=len(table)
    mp=add(b'',True);sec(0x1000,1,mp)
    add(I(len(sections))+b''.join(H(k,0)+I(n,o) for k,n,o in sorted(sections,key=lambda t:t[2])))
    raw=I(start+len(data),112,0x12345678,0,0,mp)+header+I(len(data),start)+ss+tt+pp+mm+cc+data
    raw=hashlib.sha1(raw).digest()+raw
    return b'dex\n035\0'+I(zlib.adler32(raw))+raw

