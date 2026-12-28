def luminance(s):
    nums=[int(s[i:i+2],16)/255 for i in (1,3,5)]
    return sum(w*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for v,w in zip(nums,(.2126,.7152,.0722)))
pairs=[('Main text','#F7F7F0','#0B1018'),('Muted on surface','#B5C1D1','#151D2B'),('Primary CTA','#0B1018','#F9C846'),('Blue CTA','#FFFFFF','#216FD2'),('Green card','#FFFFFF','#148156'),('Red card','#FFFFFF','#D62942'),('Error on surface','#FF8290','#151D2B'),('Destructive CTA','#FFFFFF','#AD2036'),('Focus on raised','#7EDBFF','#202B3C'),('Input border','#65738A','#0E1520')]
for label,fg,bg in pairs:
    a,b=sorted([luminance(fg),luminance(bg)])
    contrast=(b+.05)/(a+.05)
    minimum=3 if label in ('Focus on raised','Input border') else 4.5
    print(f'{label}: {contrast:.2f}:1 {"PASS" if contrast>=minimum else "FAIL"}')
    assert contrast>=minimum
