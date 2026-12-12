"""Optional managed New API preset; never embeds a user or upstream key."""
import json,re
from urllib.parse import urlsplit

ANCHOR='dhEl("button",{disabled:blocked,onClick:()=>create("DeepSeek 备用账号","https://api.deepseek.com/v1","deepseek-flash")},"DeepSeek 备用账号")'

def apply_preset(source, origin, model):
    if not origin:
        return source
    u=urlsplit(origin)
    if (u.scheme!='https' or not u.hostname or u.username or u.password
        or u.path not in ('','/') or u.query or u.fragment
        or not re.fullmatch(r'[A-Za-z0-9.-]+(?::[0-9]+)?',u.netloc)
        or not re.fullmatch(r'[A-Za-z0-9_.:/-]{1,128}',model)):
        raise ValueError('DH_GATEWAY_ORIGIN must be an HTTPS origin and model a valid API model ID')
    origin='https://'+u.netloc
    if source.count(ANCHOR)!=1:
        raise ValueError('Provider panel changed; refusing unsafe patch')
    j=lambda value:json.dumps(value,ensure_ascii=True)
    entry=(
        'dhEl("button",{disabled:blocked,onClick:()=>create("DeepHub 服务",'
        +j(origin+'/v1')+','+j(model)+')},"DeepHub 服务"),'
        +'dhEl("button",{disabled:blocked,onClick:()=>window.AndroidBridge.openExternal('
        +j(origin)+')},"账户 / 充值"),'
    )
    return source.replace(ANCHOR,entry+ANCHOR,1)
