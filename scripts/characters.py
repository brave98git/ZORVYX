"""Blender 5: blender --background --factory-startup --python scripts/characters.py"""
import bpy, bmesh, math, random, struct, json
from pathlib import Path
from mathutils import Vector, Matrix
from math import sin,cos,pi,sqrt,exp,atan2,acos
from collections import defaultdict
root=Path(__file__).resolve().parents[1]
out=root/'apps/client/assets'
work=root/'outputs'
work.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=30
scene.frame_start=1
scene.frame_end=20
random.seed(33)
tau=2*pi
V=Vector
# Coordinates for the game are +Y up and +Z forward.
def xyz(v):return (v[0],-v[2],v[1])
def rgb(h):return [((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)]
palette=dict(freckle='935c43',lash='4a2b27',sleeve='d5b894',skin='ca906c',lip='95584d',eye='ebe3d3',iris='375259',black='14121a',hair='48281d',glint='765341',gold='c59b52',steel='9ba4ae',iron='434859',hide='46291e',leather='2a1917',boots='281e1e',pants='353034',cloth='b9a17e',trim='67332b',linen='ddcaa6',gem='378693',fang='cbaf80',scale='41484b',bone='706556',muscle='564c3d',ridge='626869',ember='ff6514',fire='ffdb75',mouth='421e1b')
parts=defaultdict(lambda:[[],[]])
key='base';joint='chest'
def mesh(m,points,faces):
 vs,fs=parts[(key,joint,m)]
 k=len(vs)
 vs.extend([xyz(p) for p in points]);fs.extend([tuple(k+i for i in f) for f in faces])
def surface(m,rows,wrap=True,cap=False):
 n=len(rows[0]);faces=[]
 for i in range(len(rows)-1):
  for j in range(n if wrap else n-1):
   a=i*n+j;b=i*n+(j+1)%n;faces.append((a,b,b+n,a+n))
 if cap:
  faces.extend([tuple(reversed(range(n))),tuple(range(n*(len(rows)-1),n*len(rows)))])
 mesh(m,[p for row in rows for p in row],faces)
def loft(m,rr,n=20,fold=0,warp=None):
 rows=[]
 for k,(x,y,z,w,d) in enumerate(rr):
  row=[]
  for j in range(n):
   a=tau*j/n
   f=1+fold*(.55*sin(9*a+y*4)+.35*sin(5*a-y*39)+.3*sin(13*a+y*30))
   v=V((x+w*f*sin(a),y,z+d*f*cos(a)))
   if warp:v=warp(v,a,k)
   row.append(v)
  rows.append(row)
 surface(m,rows,True,True)
def oval(m,x,y,z,w,h,d,r=0,n=12,l=7):
 mat=Matrix.Rotation(r,3,'Z')
 rows=[]
 for j in range(l+1):
  b=pi*(j/l-.5)*.997
  rows.append([V((x,y,z))+mat@V((w*cos(b)*sin(i*tau/n),h*sin(b),d*cos(b)*cos(i*tau/n))) for i in range(n)])
 surface(m,rows,True,True)
def tube(m,points,widths,n=7,flat=1):
 pts=[V(a) for a in points];rows=[]
 if isinstance(widths,(int,float)):widths=[widths]*len(pts)
 axis=V((0,0,1))
 for i,p in enumerate(pts):
  tangent=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
  if abs(axis.dot(tangent))>.98:axis=V((1,0,0))
  left=tangent.cross(axis).normalized();axis=left.cross(tangent).normalized()
  rows.append([p+max(.0001,widths[i])*(cos(tau*j/n)*left+flat*sin(tau*j/n)*axis) for j in range(n)])
 surface(m,rows,True,True)
def arc(m,pts,r,n=8,flat=1,steps=3):
 path=[];w=[]
 if isinstance(r,(int,float)):r=[r]*len(pts)
 for i in range(len(pts)-1):
  a,b,c,d=[V(pts[max(0,min(k,len(pts)-1))]) for k in range(i-1,i+3)]
  for j in range(steps):
   t=j/steps;path.append(b+(c-a)*t/2+(2*a-5*b+4*c-d)*t*t/2+(-a+3*b-3*c+d)*t*t*t/2);w.append(r[i]*(1-t)+r[i+1]*t)
 tube(m,path+[pts[-1]],w+[r[-1]],n,flat)
def band(m,x,y,z,w,d,h):
 loft(m,[(x,y-h/2,z,w*.98,d*.98),(x,y-h*.37,z,w,d),(x,y+h*.37,z,w,d),(x,y+h*.5,z,w*.98,d*.98)],16)
def pin(m,x,y,z,size):oval(m,x,y,z,size,size,size*.55,n=8,l=4)
def side(s,pts):return [(s*x,y,z) for x,y,z in pts]
for female in [False,True]:
 tag='f' if female else 'm'
 key=tag;joint='head'
 # Temple, orbit, cheekbone, muzzle and chin relief on a continuous facial mesh.
 def face(v,a,k):
  x,y,z=v;u=abs(x)
  def bump(x0,h,w,d):return exp(-((u-x0)/w)**2-((y-h)/d)**2)
  if cos(a)>0:
   v.z+=cos(a)*(.009*bump(.04,1.645,.028,.018)-.009*bump(.033,1.674,.021,.012)+.009*bump(.03,1.69,.032,.012)+.012*bump(0,1.658,.012,.034)+.006*bump(.019,1.611,.027,.016)+.006*bump(.0,1.58,.019,.012))
   v.z+=.004*sin(a)**2*cos(a)
  return v
 head=[(1.555,.019,.018,.046),(1.563,.036,.036,.034),(1.578,.05,.055,.021),(1.597,.064,.071,.007),(1.62,.07,.082,.001),(1.648,.078,.091,-.002),(1.676,.077,.096,-.004),(1.704,.078,.097,-.006),(1.739,.076,.094,-.01),(1.768,.063,.076,-.009),(1.792,.031,.043,-.007),(1.797,.004,.006,-.006)]
 rr=[]
 for (y,w,d,z),(ny,nw,nd,nz) in zip(head,head[1:]):
  for j in range(4):
   t=j/4;rr.append((0,y+t*(ny-y),z+t*(nz-z),(w+t*(nw-w))*(.93 if female and y<1.625 else 1),d+t*(nd-d)))
 loft('skin',rr,48,warp=face)
 # Add small changes of pigment over the bridge and upper cheeks.
 rng=random.Random(7)
 for j in range(58):
  a=rng.uniform(-.82,.82)
  h=rng.uniform(1.641,1.661)
  line=min(rr,key=lambda row:abs(h-row[1]))
  q=face(V((line[3]*sin(a),h,line[2]+line[4]*cos(a))),a,0)
  pin('freckle',q.x,h,q.z+.00023,rng.uniform(.00035,.00115))
 loft('skin',[(0,1.623,.094,.006,.003),(0,1.63,.098,.015,.009),(0,1.637,.103,.013,.012),(0,1.646,.101,.01,.01),(0,1.68,.091,.007,.008),(0,1.69,.088,.005,.004)])
 for s in [-1,1]:
  oval('skin',s*.075,1.648,-.002,.013,.025,.014,s*-.15)
  oval('lip',s*.079,1.65,.009,.006,.014,.004)
  oval('skin',s*.011,1.632,.097,.008,.006,.008)
  oval('mouth',s*.009,1.629,.105,.0034,.0017,.002)
  # The lids follow the eye contour, tapering into both corners.
  oval('eye',s*.032,1.673,.084,.016,.007,.006,s*.08,16)
  pin('iris',s*.032,1.674,.089,.0067)
  pin('black',s*.032,1.674,.092,.0044)
  pin('eye',s*.029,1.675,.094,.0013)
  arc('black',side(s,[(.016,1.672,.087),(.028,1.679,.091),(.04,1.678,.09),(.05,1.675,.078)]),[.0006,.00145,.00155,.0001],6)
  arc('skin',side(s,[(.016,1.67,.086),(.03,1.667,.089),(.044,1.669,.081),(.052,1.674,.077)]),[.001,.002,.002,.0001],6)
  arc('lash',side(s,[(.018,1.68,.087),(.029,1.684,.09),(.041,1.683,.085),(.05,1.678,.078)]),[.0001,.00065,.00073,.0001],5)
  arc('lip',side(s,[(.02,1.666,.084),(.032,1.663,.087),(.045,1.666,.078)]),[.00012,.00061,.00015],5)
  for e in range(0 if female else 3):
   key='brow'+str(e)
   delta=[0,-.006,.007][e]
   arc('hair',side(s,[(.012,1.69+delta,.098),(.028,1.697+delta*.55,.096),(.044,1.697,.086),(.059,1.691,.067)]),[.002,.003 if female else .004,.0027,.0003])
   key=tag
 for e in range(0 if female else 3):
  key='lips'+str(e)
  for s in [-1,1]:
   arc('lip',side(s,[(0,1.608,.088),(.007,1.61,.087),(.022,1.606,.08)]),[.002,.003,.0004])
   arc('lip',side(s,[(0,1.602-(.006 if e==2 else 0),.086),(.012,1.603,.085),(.022,1.606,.08)]),[.003,.0025,.0005])
  oval('mouth',0,1.605,.086,.019,.004 if e==2 else .001,.0015)
 key=tag;joint='chest'
 loft('skin',[(0,1.408,-.02,.119,.077),(0,1.493,-.015,.064,.06),(0,1.556,-.009,.046,.049),(0,1.622,-.01,.05,.051)])
 w=.87 if female else 1
 loft('cloth',[(0,y,z,x*w,d) for y,x,z,d in [( .9,.16,0,.109),(.995,.148,0,.107),(1.075,.142,0,.101),(1.15,.151,0,.109),(1.26,.18,.009,.132),(1.32,.194,.005,.14),(1.374,.204,0,.116),(1.42,.2,-.009,.103),(1.461,.136,-.006,.083),(1.495,.066,-.01,.058)]],32,.022)
 band('trim',0,1.478,-.007,.087,.081,.074)
 band('gold',0,1.513,-.007,.088,.082,.007)
 # Wide waist cincher, buckle, and crossed baldric.
 for i in range(3):band('leather',0,1.011+i*.044,0,(.158-i*.001)*w,.119,.042)
 for y in [.967,1.137]:band('gold',0,y,0,.16*w,.122,.009)
 band('hide',0,.987,0,.174*w,.129,.056)
 tube('gold',[(-.037,.964,.135),(-.037,1.01,.135),(.037,1.01,.135),(.037,.964,.135),(-.037,.964,.135)],.006)
 for s in [-1,1]:
  oval('hide',s*.135*w,.924,.083,.052,.071,.037,s*.18)
  oval('leather',s*.135*w,.953,.104,.052,.034,.025,s*.18)
  pin('gold',s*.135*w,.942,.13,.008)
 for s in [-1,1]:
  joint='arm'+str(s)
  k=.84 if female else 1.07
  loft('sleeve',[(s*x,y,z,r*k,d*k) for x,y,z,r,d in [(.248,1.115,-.009,.043,.044),(.248,1.16,-.006,.048,.051),(.232,1.234,.004,.059,.066),(.219,1.3,0,.057,.064),(.204,1.359,-.008,.071,.077),(.182,1.417,-.004,.076,.076),(.169,1.459,-.008,.053,.056),(.169,1.48,-.01,.013,.018)]],20,.022)
  for y in [1.26,1.285]:band('hide',s*.223,y,0,.065*k,.07*k,.019)
  joint='forearm'+str(s)
  loft('skin',[(s*.291,.865,.026,.028,.03),(s*.269,1.044,.008,.043*k,.048*k),(s*.257,1.102,-.002,.051*k,.056*k),(s*.25,1.17,-.007,.043*k,.043*k)])
  loft('leather',[(s*.292,.86,.022,.034,.038),(s*.282,.96,.013,.041*k,.045*k),(s*.264,1.069,.003,.055*k,.059*k)],16,.035)
  for y in [.884,.91,1.044,1.069]:
   t=(y-.884)/.185
   band('gold' if y in [.884,1.069] else 'hide',s*(.291-.027*t),y,.024-.022*t,.036*(1-t)+.058*k*t,.041*(1-t)+.062*k*t,.012)
  oval('leather',s*.295,.832,.03,.033,.054,.042)
  for i in range(4):
   z=.058-i*.019
   arc('leather',side(s,[(.30,.825,z),(.296,.777+abs(i-1)*.004,z),(.272,.764,z-.003),(.257,.777,z-.006)]),[.011,.01,.009,.007],6)
  arc('hide',side(s,[(.28,.84,.053),(.265,.81,.065),(.26,.784,.051)]),[.017,.014,.01])
  joint='thigh'+str(s)
  loft('pants',[(s*x,y,z,r,d) for x,y,z,r,d in [(.096,.47,.01,.057,.061),(.096,.51,.012,.062,.068),(.094,.569,.008,.071,.073),(.092,.637,.002,.068,.075),(.091,.724,0,.08,.099),(.084,.815,-.007,.087,.106),(.076,.93,0,.086,.102),(.075,.974,0,.067,.073)]],24,.034)
  band('hide',s*.092,.67,0,.078,.093,.043)
  joint='shin'+str(s)
  loft('boots',[(s*x,y,z,r,d) for x,y,z,r,d in [(.104,.065,-.012,.05,.06),(.105,.14,-.012,.046,.053),(.104,.19,-.015,.052,.055),(.103,.249,-.014,.05,.052),(.101,.375,-.012,.066,.078),(.099,.439,-.007,.062,.067),(.097,.525,.01,.062,.062)]],20,.026)
  for y in [.146,.183,.397,.434]:
   high=y>.2
   band('hide',s*.102,y,-.009,.069 if high else .054,.08 if high else .062,.025)
   pin('gold',s*.144,y,.055 if high else .035,.008)
  joint='foot'+str(s)
  loft('boots',[(s*.104,y,z,r,d) for y,z,r,d in [(.012,.044,.063,.128),(.034,.044,.065,.13),(.062,.042,.063,.126),(.09,.005,.054,.089),(.132,-.012,.049,.054)]])
  band('black',s*.104,.015,.045,.066,.133,.027)
  band('leather',s*.104,.038,.045,.067,.132,.011)
 joint='pelvis'
 oval('pants',0,.895,0,.162,.106,.11)

# Hair clumps are swept, tapered ribbons with a separate highlight strand.
joint='head'
for style in ['crop','sweep','long','bun','bob','wild','pony']:
 key=style
 loft('hair',[(0,1.708,-.016,.085,.098),(0,1.747,-.012,.087,.105),(0,1.786,-.011,.072,.082),(0,1.806,-.01,.031,.051),(0,1.811,-.011,.003,.004)],24,.02)
 oval('hair',0,1.705,-.049,.086,.104,.072)
 for i in range(32):
  a=tau*i/32
  x=sin(a);z=cos(a);front=z>.43
  length=random.uniform(.103,.142) if front else random.uniform(.174,.22)
  if style in ['crop','wild','sweep']:length*=.83
  if front and style in ['sweep','bun','pony']:length*=.75+.35*abs(x)
  lift=random.uniform(-.007,.02)
  p=[(-.021,1.8+lift*.2,-.024),(.042*x-.014,1.799+lift,.061*z-.019),(.081*x,1.758+lift,.104*z-.007)]
  if not front and style in ['long','bob','pony']:
   l={'long':.52,'bob':.26,'pony':.28}[style]+random.uniform(-.035,.022)
   p.extend([(.093*x,1.635,.102*z-.013),(.103*x,1.56,.125*z-.026),(.121*x+.009*sin(i),1.822-l,.129*z-.065)])
  else:
   flare=1.17 if style=='wild' or style=='crop' and not front else 1.02
   p.append((.093*x*flare+(.019 if front else 0),1.812-length,.111*z*flare-.008))
  if style in ['crop','wild'] and i%4==1:
   p[-1]=(.094*x+.028,1.783+random.uniform(-.025,.04),.099*z-.04)
  if style=='sweep' and front:
   p[-1]=(.056*x+.047,1.715-.021*x,.087*z)
  widths=[.013,.022,.019]+([.017,.015] if len(p)>4 else [])+[.0003]
  arc('hair',p,widths,6,.54,2)
  for k in [-1,1]:
   tube('glint',[(u+.009*x+.008*k*z,v+.008,w+.009*z-.008*k*x) for u,v,w in p],[r*.107 for r in widths],4,.72)
  arc('glint',[(u+.009*x,v+.006,w+.009*z) for u,v,w in p],[r*.19 for r in widths],4,.5,2)
 for s in [-1,1]:
  for j in range(8):
   z=.055-j*.012
   arc('hair',side(s,[(.053,1.775,z),(.085,1.715,z-.012),(.079,1.647+.005*j,z-.018)]),[.016,.013,.001],6)
 if style in ['wild','crop']:
  for j in range(17):
   x=random.uniform(-.069,.069);z=random.uniform(-.05,.036)
   arc('hair',[(x*.67,1.766,z),(x,1.806,z-.011),(x*1.23+.026,1.825+random.random()*.034,z-.045)],[.027,.016,.0003],6,.7)
 if style in ['bun','pony']:
  oval('hair',0,1.803,-.085,.063,.061,.056)
  band('gold',0,1.79,-.085,.064,.059,.009)
  if style=='pony':
   for i in range(7):
    x=.026*sin(i*4)
    arc('hair',[(x,1.79,-.1),(x,1.764,-.173),(x+.02,1.568,-.185),(x-.02,1.414,-.23)],[.022,.033,.024,.001],6)
key='glasses'
for s in [-1,1]:
 tube('gold',[(.034*s+.027*cos(i*tau/24),1.673+.02*sin(i*tau/24),.105-.012*s*cos(i*tau/24)) for i in range(25)],.0019,5)
tube('gold',[(-.009,1.678,.109),(0,1.682,.112),(.009,1.678,.109)],.002)
key='circlet'
band('gold',0,1.742,-.006,.093,.114,.011)
pin('gem',0,1.737,.111,.013)
key='wrap'
band('trim',0,1.733,-.005,.094,.116,.038)
key='scarf';joint='chest'
for k in range(4):
 loft('trim',[(0,1.429+.032*k,-.01,.174-.012*k,.144-.01*k),(0,1.463+.032*k,0,.167-.011*k,.14-.01*k),(0,1.475+.03*k,0,.136-.011*k,.127-.01*k)],32,.035,lambda v,a,k:v-V((0,.068*max(0,cos(a))**4,0)))
key='strap'
for s in [-1,1]:
 path=[(.16*s,1.444,.084),(.115*s,1.386,.131),(.044*s,1.294,.172),(-.089*s,1.166,.131),(-.141*s,1.082,.066)]
 arc('hide',path,.023,8,.27)
 arc('gold',[(x+.013,y,z+.006) for x,y,z in path],.0017,4)
 oval('gold',.117*s,1.389,.142,.019,.022,.007)
key='quiver'
tube('hide',[(.044,1.02,-.143),(-.22,1.524,-.184)],[.053,.074],14)
for i in range(6):
 x=-.22+.041*cos(i);z=-.184+.036*sin(i);y=1.709+.031*sin(3*i)
 tube('gold',[(x,1.495,z),(x-.109,y,z)],.004,5)
 tube('linen',[(x-.071,y-.073,z),(x-.109,y,z)],[.007,.017],5,.49)
key='mantle'
for j in range(3):
 loft('trim',[(0,1.258+j*.051,0,.324-j*.03,.198-j*.018),(0,1.48,-.009,.179,.131),(0,1.528,-.01,.091,.082)],40,.026,lambda v,a,k:v+V((0,.066*cos(a)**2 if k==0 else 0,0)))
key='coat';joint='pelvis'
for k,m in enumerate(['cloth','trim','gold']):
 rows=[]
 for j in range(11):
  t=j/10
  row=[]
  for i in range(39):
   a=.89+4.5*i/38
   r=1+.045*sin(13*a+2*t)*t
   row.append(((.163+.186*t)*sin(a)*r,.997-.769*t+.049*sin(a*3)*t,(.121+.135*t)*cos(a)*r-.125*t))
  rows.append(row)
 if k==0:surface(m,rows[:-1],False)
 if k==1:
  surface(m,rows[-2:],False)
 if k==2:
  tube(m,rows[-1],.007,5)
  for i in [0,38]:tube(m,[row[i] for row in rows],.008,5)
key='tunic'
# Split riding tunic follows the thigh on each side.
for s in [-1,1]:
 joint='thigh'+str(s)
 rows=[]
 for i in range(8):
  f=i/7
  rows.append([(s*(.083+(.086+f*.036)*sin(a)),.966-.232*f+.043*f*cos(a),(.137+f*.013)*cos(a)*(1+.04*sin(9*a))) for a in [-.64+.155*j for j in range(28)]])
 surface('cloth',rows,False)
 tube('gold',rows[-1],.004)
 tube('trim',[row[0] for row in rows],.006)
key='mail';joint='chest'
loft('steel',[(0,y,z,w,d) for y,z,w,d in [(1.107,0,.16,.132),(1.187,0,.169,.131),(1.31,.013,.195,.154),(1.392,.006,.21,.144),(1.452,-.009,.177,.115),(1.48,0,.108,.086)]],24,.004,lambda v,a,k:v+V((0,-.042*max(cos(a),0)**8,.021*max(cos(a),0)**12)))
for i in range(3):
 band('iron',0,1.061+i*.041,0,.17,.148,.04)
 band('gold',0,1.045+i*.041,0,.172,.15,.006)
for s in [-1,1]:
 arc('gold',side(s,[(.15,1.441,.07),(.096,1.353,.15),(0,1.23,.166)]),.006)
 joint='arm'+str(s)
 for j in range(3):
  w=.112-j*.009;y=1.413-j*.039;x=s*(.189+.014*j)
  loft('steel',[(x,y-.034,0,w,.119-j*.008),(x,y+.019,0,w*.91,.106-j*.008),(x,y+.069,0,w*.52,.066),(x,y+.078,0,.027,.029)])
  band('gold',x,y-.033,0,w+.002,.121-j*.008,.009)
 joint='shin'+str(s)
 oval('iron',s*.096,.497,.043,.076,.086,.056,s*.045)
 loft('steel',[(s*.104,.138,.025,.046,.04),(s*.1,.298,.021,.068,.064),(s*.1,.45,.022,.076,.067),(s*.1,.476,.022,.041,.042)],12)
 joint='chest'
key='sash'
for s in [-1,1]:
 arc('trim',side(s,[(.125,1.469,.06),(.108,1.358,.137),(-.026,1.183,.151),(-.12,1.09,.106)]),.042,10,.32)
 for k in range(4):
  joint='forearm'+str(s)
  band('linen',s*(.286-k*.005),.899+.037*k,.015,.042+.006*k,.05+.006*k,.039)
 joint='chest'

# Riveted asymmetric guard, segmented greaves and reinforced seams.
key='guard';joint='arm1'
for i in range(3):
 y=1.405-i*.052
 loft('steel',[(.202+.013*i,y-.031,0,.099,.112),(.196+.013*i,y+.018,0,.105,.12),(.173+.013*i,y+.077,-.005,.081,.087),(.15+.013*i,y+.097,0,.036,.051)],14)
 band('iron',.203+.013*i,y-.033,0,.104,.118,.013)
 for k in range(4):pin('gold',.201+.013*i+.098*sin(k*.41),y-.015,.115*cos(k*.41),.006)
key='detail';joint='chest'
for s in [-1,1]:
 for k in range(7):
  y=1.083+.045*k;z=.139+.027*sin(k*.42)
  tube('hide',[(s*.019,y,z),(s*.035,y,z-.004)],.005,5)
  pin('gold',s*.031,y,z,.004)
 joint='forearm'+str(s)
 for i in range(5):
  t=i/5
  tube('hide',side(s,[(.252-.015*t,.929+.021*i,.035),(.316-.018*t,.944+.021*i,.044)]),.008,5)
  pin('gold',s*(.307-.017*t),.947+.021*i,.047,.004)
 joint='shin'+str(s)
 for k in range(5):
  tube('leather',side(s,[(.069,.23+k*.029,.037),(.134,.242+k*.029,.041)]),.006,6)
  pin('gold',s*.135,.241+k*.029,.045,.004)
 joint='chest'
key='beast'
for part,m,vertices,idx in json.loads((work/'beast.json').read_text()):
 joint=part if part!='body' else 'chest'
 pts=[vertices[i:i+3] for i in range(0,len(vertices),3)]
 x,y,z=[sum(x)/len(pts) for x in zip(*pts)]
 s=1 if x>0 else -1
 # Replace the original continuous limb shells with articulated sections.
 if joint.startswith(('thigh','arm')) and m=='muscle' and max(p[1] for p in pts)-min(p[1] for p in pts)>1:continue
 if joint.startswith('thigh') and y<.75:joint=('foot' if y<.21 else 'shin')+str(s)
 if joint.startswith('arm') and y<1.8:joint='forearm'+str(s)
 if z<-.95:continue
 if m=='fang' and 2.6<y<2.9 and z>.85:continue
 if y>2.58 and z>.76:
  for p in pts:
   p[0]*=.86
   p[1]+=.94*p[0]**2
   p[2]+=.065*(1-abs(p[0])*3.4)
 if joint=='chest' and y>2.58 and z>.12 and abs(x)<.66:joint='head'
 if m=='scale' and joint=='chest' and z>.32 and y<2.58:
  for p in pts:p[1]+=.26*(abs(p[0])-abs(x))
 mesh(m,pts,[idx[i:i+3] for i in range(0,len(idx),3)])
def carapace(x,y,z,w,h,d,slant=0):
 # Tapered keeled scutes with raised edges, aligned down the limbs.
 rows=[]
 for t,r in [(0,.035),(.19,.71),(.47,1),(.7,.93),(.92,.57),(1,.12)]:
  row=[]
  for j in range(14):
   a=tau*j/14;u=w*sin(a)*r
   row.append((x+u,y+(t-.5)*h+slant*u,z+r*d*(cos(a)+.38*max(0,cos(a))**14)))
  rows.append(row)
 surface('scale',rows,True,True)
 tube('ridge',[row[0] for row in rows],[.001,.012,.018,.013,.007,.001])
for s in [-1,1]:
 joint='head'
 # Recess the smaller teeth behind a pair of asymmetric canines.
 for j in range(6):
  x=.019+j*.036;z=1.118-x*x*3.7
  h=2.821+.92*x*x
  l=[.068,.086,.075,.143,.091,.072][j]
  arc('fang',side(s,[(x,h,z-.018),(x,h-.03,z),(x-.009,h-l,z-.025)]),[.017,.015,.0001])
  arc('fang',side(s,[(x,2.669+x*x,z-.061),(x+.008,2.72+x*x,z-.033),(x+.002,2.75+.026*sin(j)+x*x,z-.02)]),[.019,.014,.0001])
 arc('ridge',side(s,[(.04,2.921,1.104),(.136,2.928,1.051),(.246,3.008,.791),(.387,3.211,.51)]),[.022,.038,.068,.001])
 for j in range(3):
  arc('scale',side(s,[(.072,2.613,1.004-j*.092),(.217,2.694,.846-j*.077),(.347,2.811,.617-j*.095),(.467,2.898,.456-j*.089)]),[.033,.057,.065,.001])
  carapace(s*(.124+j*.105),3.173-j*.055,.741-j*.081,.096,.341,.083,s*.49)
  arc('ridge',side(s,[(.187,2.811-j*.04,.69),(.325,2.867-j*.05,.605),(.476,2.935-j*.044,.44)]),[.05,.075,.001])
 for j in range(4):
  arc('ridge',side(s,[(.018,3.11,.774),(.047+j*.026,3.253,.665),(.088+j*.072,3.39,.399)]),[.012,.043,.001])
 joint='chest'
 for j in range(5):
  carapace((.59+.15*j)*s,2.563-.064*j,.234+.15*sin(.8*j),.175,.571,.158,s*.48)
  arc('bone',side(s,[(.71+.114*j,2.656-.056*j,.124),(.811+.133*j,2.791-.033*j,.151),(.859+.152*j,3.046-.061*j,.093)]),[.107,.069,.001])
 for j in range(8):
  carapace(s*(.32-.018*j),2.767-j*.208,-.357,.321,.544,.171,s*.39)
 for j in range(4):
  arc('ridge',side(s,[(.208,2.764,-.089+j*.079),(.476,2.79,-.112+j*.079),(.777,2.57,-.093+j*.079)]),[.029,.07,.012])
 joint='arm'+str(s)
 tube('muscle',side(s,[(.81,2.65,0),(.856,2.48,0),(.989,2.1,.002),(1.068,1.834,-.08),(1.068,1.72,-.08)]),[.09,.288,.261,.17,.1],16)
 joint='forearm'+str(s)
 tube('muscle',side(s,[(1.068,1.94,-.08),(1.068,1.834,-.08),(1.121,1.668,-.055),(1.185,1.29,.089),(1.18,1.08,.2),(1.18,.88,.23)]),[.085,.173,.241,.146,.158,.065],16)
 for j in range(3):
  carapace(s*(1.188+.024*j),1.33+.157*j,.179,.167,.389,.071,s*.56)
 joint='thigh'+str(s)
 tube('muscle',side(s,[(.293,1.34,0),(.325,1.256,-.024),(.405,.982,.034),(.51,.72,.115),(.51,.61,.115)]),[.072,.24,.291,.195,.096],18)
 for j in range(4):carapace(s*(.506-.019*j),.902+.117*j,.269,.186,.32,.127,s*.59)
 joint='shin'+str(s)
 tube('muscle',side(s,[(.51,.84,.115),(.51,.72,.115),(.48,.512,-.111),(.536,.336,-.115),(.547,.155,-.036)]),[.095,.19,.193,.145,.12],16)
 joint='foot'+str(s)
 loft('muscle',[(.553*s,.025,.096,.194,.292),(.547*s,.155,.09,.183,.291),(.54*s,.244,-.036,.12,.177),(.54*s,.286,-.036,.065,.093)])
 for j in [-1,0,1]:oval('scale',s*(.55+.119*j),.125,.277,.083,.097,.139)
 joint='shin'+str(s)
 for j in range(3):carapace(.535*s,.297+.11*j,.117,.117,.236,.089,s*.16)
tail=[(0,1.16,-.234),(.039,.834,-.675),(.104,.469,-1.115),(.202,.438,-1.58),(.337,.385,-2.084),(.314,.369,-2.561),(.139,.399,-3.142)]
for i in range(6):
 joint='tail'+str(i)
 a,b=map(V,tail[i:i+2]);r=.308-i*.045
 tube('muscle',[a-(b-a)*.1,b+(b-a)*.1],[r,max(.004,r-.044)],14)
 for k in range(3):
  c=a.lerp(b,k/3)
  oval('scale',*c,r*1.03,r*1.09,.184,0,12,6)
  tube('bone',[c+V((0,r,0)),c+V((0,r*1.67,-.121))],[r*.3,.001])
# Each Blender object is one material section of a named joint. Export common
# geometry once. Characters share these sections and choose their own finishes.
library={};data=bytearray();entries=[]
for (category,part,m), (verts,faces) in parts.items():
 me=bpy.data.meshes.new('.'.join((category,part,m)))
 me.from_pydata(verts,[],faces);me.update()
 bm=bmesh.new();bm.from_mesh(me)
 bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000008)
 bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
 if category=='beast' and m in ['scale','ridge','bone','muscle']:
  bm.normal_update()
  for v in bm.verts:
   x,y,z=v.co
   n=(sin(43*x+33*z)*cos(58*y-15*z)+.62*sin(86*x-48*y+22*z)+.5*sin(141*z+31*x))
   v.co+=v.normal*(n*.0054 if m=='scale' else n*.0037)
 bm.to_mesh(me);bm.free()
 me.update();me.calc_loop_triangles()
 for p in me.polygons:p.use_smooth=True
 if len(me.vertices)>65535:raise RuntimeError(me.name)
 for v in me.vertices:
  x,y,z=v.co;nx,ny,nz=v.normal
  data.extend(struct.pack('<hhhbbb',round(x*7900),round(z*7900),round(-y*7900),round(nx*127),round(nz*127),round(-ny*127)))
 for tri in me.loop_triangles:data.extend(struct.pack('<HHH',*tri.vertices))
 library[category,part,m]=me
 entries.append([category,part,m,len(me.vertices),len(me.loop_triangles)*3])
print('Mesh bytes',len(data),'sections',len(entries),flush=True)
(out/'roster.bin').write_bytes(data)
names=['Krothar','Reid','Kai','Valerius','Zane','Elena','Lyra','Seraphina','Chloe']
heights=[3.85,1.82,1.75,1.86,1.9,1.70,1.68,1.62,1.58]
hair=['crop','wild','sweep','wild','bun','pony','long','bob']
costumes=['guard strap tunic','strap scarf','glasses mantle coat','wrap sash','mail tunic','quiver strap tunic','mantle coat','scarf tunic']
clothes=['c9bba3','643e2b','342942','2e2829','2e4b7b','425030','cdbada','24232f']
colours=['533322','173239','c0cfde','181722','d4a657','8c4026','b89cd5','171722']
skins=['c48864','b97d59','d79e79','995432','e3ab89','ce8e6b','dfaa91','ce9374']
trims=['724530','334b51','3c2c52','bc905b','233c69','495f34','9476b3','353442']
def skeleton(beast):
 joints={'pelvis':['',0,1.13 if beast else .916,0],'chest':['pelvis',0,1.43 if beast else 1.035,0],'head':['chest',0,2.828 if beast else 1.545,.25 if beast else 0]}
 for s in (-1,1):
  k=str(s)
  joints['thigh'+k]=['pelvis',s*(.375 if beast else .081),1.113 if beast else .915,0]
  joints['shin'+k]=['thigh'+k,s*(.505 if beast else .096),.715 if beast else .51,.111 if beast else .01]
  joints['foot'+k]=['shin'+k,s*(.54 if beast else .104),.161 if beast else .11,-.036 if beast else -.008]
  joints['arm'+k]=['chest',s*(.817 if beast else .18),2.499 if beast else 1.408,0]
  joints['forearm'+k]=['arm'+k,s*(1.06 if beast else .25),1.807 if beast else 1.145,-.076 if beast else -.007]
 if beast:
  for i in range(6):joints['tail'+str(i)]=['pelvis' if i==0 else 'tail'+str(i-1),*tail[i]]
 return joints
# One complete, loopable performance at 30 fps. Rotations are local XYZ in game coordinates.
def motion(t,beast):
 # Solve the two links to the ankle. The planted foot travels at a constant
 # speed relative to the hip, then lifts into a higher recovery arc.
 phase=t*tau;v=cos(phase-.84)
 step=t%.5
 dy=(-.071-.075*sin(pi*step/.32)) if step<.32 else (-.071+.094*sin(pi*(step-.32)/.18))
 if beast:dy=dy*.94
 poses={'pelvis':[0,-.109*v,.041*sin(phase)],'chest':[.105 if beast else .165,.303*v,-.076*sin(phase)],'head':[-.103,-.187*v,.032*sin(phase)]}
 for s in (-1,1):
  k=str(s);u=(t+(0 if s==1 else .5))%1
  if u<.32:
   z=.36-2.34*u
   lift=.071*max(0,(u-.225)/.095)
   roll=.65*max(0,(u-.215)/.105)
  else:
   stops=[(.32,-.389,.071,.65),(.445,-.513,.331,1.12),(.555,-.326,.492,1.18),(.7,.094,.355,.63),(.842,.375,.184,.12),(.943,.429,.077,-.08),(1,.36,0,0)]
   for l,r in zip(stops,stops[1:]):
    if l[0]<=u<=r[0]:
     f=(u-l[0])/(r[0]-l[0]);z,lift,roll=[a+f*(b-a) for a,b in zip(l[1:],r[1:])];break
  upper,lower=(.415,.576) if beast else (.405,.4)
  if beast:z*=1.25;lift*=1.22;roll*=.24
  down=upper+lower+dy-lift
  knee=acos(max(-1,min(1,(z*z+down*down-upper**2-lower**2)/(2*upper*lower))))
  thigh=-atan2(z,down)-atan2(lower*sin(knee),upper+lower*cos(knee))
  rest= .273 if beast else .025
  poses['thigh'+k]=[thigh+rest,0,.019*s]
  poses['shin'+k]=[knee-rest-(.258 if beast else .045),0,0]
  poses['foot'+k]=[-thigh-knee+roll+(.258 if beast else .045),0,0]
  swing=cos(tau*(u-.014))
  poses['arm'+k]=[(.57 if beast else .89)*swing+(.056 if beast else .28),-.165*s,.121*s]
  poses['forearm'+k]=[-(.58 if beast else 1.31)+.24*swing,.12*s,0]
 if beast:
  for i in range(6):poses['tail'+str(i)]=[.009*sin(phase*2-.62*i),.078*sin(phase-.55*i),0]
 return [dy+(.051 if beast else .023),poses]
roster=[];materials={}
def material(hexcode,m):
 if (hexcode,m) in materials:return materials[hexcode,m]
 ma=bpy.data.materials.new(m);ma.diffuse_color=(*rgb(hexcode),1)
 ma.metallic=.58 if m in ['gold','steel','iron'] else .13 if m in ['scale','ridge'] else 0
 ma.roughness=.4 if ma.metallic else .68
 bs=ma.node_tree.nodes.get('Principled BSDF')
 bs.inputs['Base Color'].default_value=ma.diffuse_color
 bs.inputs['Roughness'].default_value=ma.roughness
 bs.inputs['Metallic'].default_value=ma.metallic
 if m not in ['eye','iris','black','ember']:
  nodes=ma.node_tree.nodes;links=ma.node_tree.links
  tex=nodes.new('ShaderNodeTexCoord')
  noise=nodes.new('ShaderNodeTexNoise')
  noise.inputs['Scale'].default_value=250 if m=='skin' else 87 if m in ['scale','bone'] else 156
  noise.inputs['Detail'].default_value=3
  links.new(tex.outputs['Object'],noise.inputs['Vector'])
  bump=nodes.new('ShaderNodeBump')
  bump.inputs['Strength'].default_value=.21
  bump.inputs['Distance'].default_value=.0018 if m=='skin' else .009
  links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],bs.inputs['Normal'])
 materials[hexcode,m]=ma
 return ma
for i,name in enumerate(names):
 b=i==0;n=i-1
 selected=['beast'] if b else [('m' if i<=4 else 'f'),hair[n],'detail',*costumes[n].split(),'brow0','lips0']
 colors={} if b else dict(hair=colours[n],glint=''.join('%02x'%min(255,int(colours[n][j:j+2],16)+22) for j in (0,2,4)),cloth=clothes[n],skin=skins[n],trim=trims[n],sleeve=skins[n] if i in [2,4,6,8] else clothes[n],pants='26232b' if i!=6 else '4a3427',iris=['60331c','356c69','4a5871','633f24','335a8c','407349','875da2','4f2a1f'][n])
 sk=skeleton(b);frames=[motion(j/20,b) for j in range(20)]
 roster.append(dict(name=name,height=heights[i],selected=selected,colors=colors))
 collection=bpy.data.collections.new(name);scene.collection.children.link(collection)
 def empty(label):
  ob=bpy.data.objects.new(name+' '+label,None);collection.objects.link(ob);ob.empty_display_size=.03;return ob
 base=empty('root');base.location.x=0 if b else 2+i*.97;base.scale=(1,1,1) if b else (heights[i]/1.83,)*3
 nodes={'':base}
 for label,(parent,*pos) in sk.items():
  ob=empty(label);ob.parent=nodes[parent];nodes[label]=ob
  if label=='head' and not b:
   ob.scale=([1.03,.955,.98,1.08,.96,.95,.94,.965][n],[1.02,.96,1.04,1,.98,1.02,.96,1][n],1)
  ob.location=V(xyz(pos))-V(xyz(sk[parent][1:]) if parent else (0,0,0))
 for (category,label,m),me in library.items():
  if category not in selected:continue
  ob=bpy.data.objects.new(name+' '+me.name,me);collection.objects.link(ob);ob.parent=nodes[label]
  ob.location=-V(xyz(sk[label][1:]))
  ma=material(colors.get(m,palette[m]),m)
  if not me.materials:me.materials.append(ma)
  ob.material_slots[0].link='OBJECT';ob.material_slots[0].material=ma
 for j,(dy,pose) in enumerate(frames+[frames[0]]):
  for label,angles in pose.items():
   ob=nodes[label];ob.rotation_mode='QUATERNION'
   x,y,z=angles
   ob.rotation_quaternion=(Matrix.Rotation(x,3,'X')@Matrix.Rotation(y,3,'Z')@Matrix.Rotation(-z,3,'Y')).to_quaternion()
   ob.keyframe_insert(data_path='rotation_quaternion',frame=j+1)
  nodes['pelvis'].location.z=sk['pelvis'][2]+dy
  nodes['pelvis'].keyframe_insert(data_path='location',frame=j+1)
scene.frame_set(3)
(out/'roster.json').write_text(json.dumps(dict(entries=entries,palette=palette,roster=roster,joints=[skeleton(False),skeleton(True)],cycles=[[motion(j/20,b) for j in range(20)] for b in (False,True)]),separators=(',',':')))
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(work/'ZORVYX.blend'),compress=True)

