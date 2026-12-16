"""Regenerate the offline alarm sounds with Python 3. Keep the original Signal Fire."""
import array
import json
import math
from pathlib import Path
import random
import wave

root = Path(__file__).parent / "Dayline" / "Tones"
rate = 22050
catalog = []
groups = [
    ("Pulses", ["Double tap","Wake pulse","Pips","Rapid pulse","Long call","Staccato","Pager","Tripwire"]),
    ("Buzzers", ["Desk buzzer","Static buzz","Wake drill","Rattle","Electric buzz","Door buzzer","Clacker","Relay"]),
    ("Horns", ["Air horn","Harbor horn","Truck horn","Fog blast","Brass blast","Short honk","Freight horn","Ferry call"]),
    ("Sweeps", ["Siren","Whoop","Rising sweep","Falling sweep","Wail","Fast sweep","Alternator","Scan"]),
    ("Mechanical", ["Twin bell","Clock hammer","Ratchet","Metal strike","Knocker","Click train","Service bell","Hammer bell"]),
    ("Noise", ["Rain bursts","Air brake","Steam","Radio static","Wind rush","White noise","Spray","Drum roll"]),
    ("Urgent", ["Rapid alert","Signal Fire"])
]
# Each envelope describes pulse start and width in fractions of one cycle.
patterns = [[(0,.2),(.31,.2)],[(0,.65)],[(0,.1),(.21,.1),(.42,.1)],[(i/5,.11) for i in range(4)],[(0,.84)],[(0,.07),(.13,.07),(.37,.27)],[(0,.27),(.39,.1),(.56,.1)],[(i/7,.08) for i in range(6)]]
def make(g,j):
    rng = random.Random(191*g+j)
    period = [.94,1.24,1.46,.88,1.7,.81,1.12,1.5][j]
    cycle = round(rate*period)
    pitch = [[870,540,1400,1070,750,1820,1280,680],[190,132,310,92,240,154,510,260],
        [388,245,304,154,410,530,210,290],[550,440,590,720,380,620,520,900],
        [1430,920,422,700,310,602,1680,1150],[480]*8,[1450]][g][j]
    phase = 0
    filtered = 0
    for i in range(cycle*3):
        x = (i%cycle)/cycle
        u = x if g==3 else next(( (x-a)/b for a,b in patterns[j] if a<=x<a+b),None)
        if u is None:
            yield 0
            continue
        amp = min(1, u*55,(1-u)*45)
        noise = rng.uniform(-1,1)
        filtered += (.08+.1*j)*(noise-filtered)
        shift = 1
        if g==3:
            shift += [.8*(1-math.cos(2*math.pi*x)),1.6*x*x,1.3*x,1.4*(1-x),1.1*math.sin(math.pi*x),.6*(1-math.cos(8*math.pi*x)),.55*int(6*x%2),1.2*(x*3%1)][j]
        phase += math.tau*pitch*shift/rate
        s=math.sin(phase)
        if g==0: v=s+.22*math.sin(phase*2)
        elif g==1: v=math.tanh(6*s)+.4*filtered+.24*math.sin(phase*5)
        elif g==2: v=math.tanh(2*s)+.73*math.sin(phase*1.082)+.43*math.sin(phase*2.04)
        elif g==3: v=s+.23*math.sin(phase*2)
        elif g==4: v=(s+.69*math.sin(phase*1.53)+.5*math.sin(phase*2.18)+.35*noise)*math.exp(-4*u)
        elif g==5: v=filtered*(1+.5*math.sin(x*math.tau*(j+2)))
        else: v=math.tanh(2*s)*(.6+.4*math.cos(phase/22))
        yield amp*v

def save(path,data):
    with wave.open(str(path),"wb") as out:
        out.setparams((1,2,rate,0,"NONE",""))
        out.writeframes(array.array("h",(round(32767*v) for v in data)).tobytes())

for g,(group,names) in enumerate(groups):
    for j,name in enumerate(names):
        key = f"Dayline{len(catalog)+1:02}"
        base = root/(key+".wav")
        if name=="Signal Fire":
            with wave.open(str(base),"rb") as original:
                samples = array.array("h",original.readframes(original.getnframes()))
        else:
            samples = list(make(g,j))
        peak = max(map(abs,samples))
        norm = [v/peak for v in samples]
        if name!="Signal Fire": save(base,(.55*v for v in norm))
        for suffix,gain,ceiling in [("loud",1.7,.91),("max",4,.98)]:
            save(root/(key+"-"+suffix+".wav"),(ceiling*math.tanh(gain*v)/math.tanh(gain) for v in norm))
        bars=[round(100*max(map(abs,norm[i*len(norm)//96:(i+1)*len(norm)//96]))**.55) for i in range(96)]
        catalog.append(dict(id=key,name=name,group=group,seconds=round(len(samples)/rate,3),wave=bars))
(root/"ringtones.json").write_text(json.dumps(catalog,separators=(",",":"))+"\n")
