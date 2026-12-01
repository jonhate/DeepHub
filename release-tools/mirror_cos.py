#!/usr/bin/env python3
"""Mirror an already-published DeepHub release. Never publish a manifest before verifying the public APK."""
import argparse
import hashlib
import json
import os
import pathlib
import re
import unittest
import urllib.error
import urllib.parse
import urllib.request

def digest(data):
    return hashlib.sha256(data).hexdigest()

def manifest(meta, apk, base):
    tag, name, code, sha = (meta[k] for k in ("tag", "apk", "versionCode", "sha256"))
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag) or name != "deephub-"+tag[1:]+".apk":
        raise ValueError("Unexpected tag or asset name")
    if type(code) is not int or code <= 0 or not re.fullmatch(r"[a-f0-9]{64}",sha) or digest(apk)!=sha:
        raise ValueError("APK metadata/hash mismatch")
    u=urllib.parse.urlsplit(base)
    if u.scheme!="https" or not u.hostname or u.username or u.password or u.query or u.fragment or u.port not in (None,443):
        raise ValueError("Expected a dedicated HTTPS download base")
    if u.hostname.endswith(".myqcloud.com") or u.hostname.endswith(".tencentcos.cn"):
        raise ValueError("Use a custom HTTPS domain: new COS default domains block APK downloads")
    return {"tag_name":tag,"versionCode":code,"draft":False,"prerelease":False,
            "body":"DeepHub 正式版。覆盖安装，勿卸载旧版。","assets":[
                {"name":name,"browser_download_url":base.rstrip("/")+"/"+name,"sha256":sha,"size":len(apk)}]}

def public_get(url, cors=False):
    headers={"Cache-Control":"no-cache","User-Agent":"DeepHub-Mirror-Verify/1"}
    if cors: headers["Origin"]="null"
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=45) as res:
        if urllib.parse.urlsplit(res.geturl()).netloc!=urllib.parse.urlsplit(url).netloc:
            raise ValueError("Unexpected redirect host")
        if cors and res.headers.get("Access-Control-Allow-Origin") not in ("*","null"):
            raise ValueError("Manifest missing public WebView CORS")
        return res.read()

def optional_get(url):
    try: return public_get(url)
    except urllib.error.HTTPError as e:
        if e.code==404: return None
        raise

def publish(meta, apk, base, put, get=public_get, existing=optional_get):
    m=manifest(meta,apk,base)
    base=base.rstrip("/")
    name=m["assets"][0]["name"]
    latest=base+"/latest.json"
    old=existing(latest)
    if old is not None:
        previous=json.loads(old)
        if int(previous["versionCode"])>m["versionCode"]:
            raise ValueError("Refusing to roll back latest.json")
        if int(previous["versionCode"])==m["versionCode"] and (previous["tag_name"]!=m["tag_name"] or previous["assets"][0]["sha256"]!=meta["sha256"]):
            raise ValueError("Refusing to replace a version with different bytes")
    remote=existing(base+"/"+name)
    if remote is None:
        put(name,apk,"application/vnd.android.package-archive","public,max-age=31536000,immutable")
    elif digest(remote)!=meta["sha256"]:
        raise ValueError("Existing versioned APK has different bytes")
    if digest(get(base+"/"+name))!=meta["sha256"]:
        raise ValueError("Public APK hash mismatch")
    payload=(json.dumps(m,ensure_ascii=False,indent=2)+"\n").encode()
    put("latest.json",payload,"application/json; charset=utf-8","no-cache,max-age=0,must-revalidate")
    if get(latest,cors=True)!=payload:
        raise ValueError("Public manifest verification failed (check cache/CORS)")
    return m

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--manifest",default="release-input/release.json")
    parser.add_argument("--apk",required=True)
    parser.add_argument("--dry-run",action="store_true")
    args=parser.parse_args()
    meta=json.loads(pathlib.Path(args.manifest).read_text())
    apk=pathlib.Path(args.apk).read_bytes()
    base=os.environ["COS_PUBLIC_BASE"].rstrip("/")
    m=manifest(meta,apk,base)
    if args.dry_run:
        print(json.dumps(m,ensure_ascii=False)); return
    from qcloud_cos import CosConfig,CosS3Client
    client=CosS3Client(CosConfig(Region=os.environ["COS_REGION"],SecretId=os.environ["COS_SECRET_ID"],SecretKey=os.environ["COS_SECRET_KEY"],Scheme="https"))
    bucket=os.environ["COS_BUCKET"]
    prefix=os.environ.get("COS_PREFIX","deephub").strip("/")
    def put(name,data,ctype,cache):
        client.put_object(Bucket=bucket,Key=(prefix+"/" if prefix else "")+name,Body=data,ContentType=ctype,CacheControl=cache)
    print(json.dumps(publish(meta,apk,base,put),ensure_ascii=False))

class MirrorTests(unittest.TestCase):
    def setUp(self):
        self.apk=b"test APK"
        self.meta={"tag":"v1.2.2","apk":"deephub-1.2.2.apk","sha256":digest(self.apk),"versionCode":14}
        self.base="https://download.example.test/deephub"
        self.store={}; self.writes=[]
    def put(self,n,b,*args): self.store[self.base+"/"+n]=b; self.writes.append(n)
    def get(self,u,cors=False): return self.store[u]
    def run_publish(self): return publish(self.meta,self.apk,self.base,self.put,self.get,self.store.get)
    def test_order_and_retry(self):
        self.run_publish(); self.assertEqual(self.writes,["deephub-1.2.2.apk","latest.json"])
        self.run_publish(); self.assertEqual(self.writes.count("deephub-1.2.2.apk"),1)
    def test_hash_mismatch(self):
        self.meta["sha256"]="0"*64
        with self.assertRaises(ValueError): self.run_publish()
        self.assertEqual(self.writes,[])
    def test_domain(self):
        with self.assertRaises(ValueError): manifest(self.meta,self.apk,"https://x.cos.ap-nanjing.myqcloud.com")
    def test_existing_conflict(self):
        self.store[self.base+"/deephub-1.2.2.apk"]=b"wrong"
        with self.assertRaises(ValueError): self.run_publish()
        self.assertNotIn("latest.json",self.writes)
    def test_public_verify_failure(self):
        with self.assertRaises(ValueError):
            publish(self.meta,self.apk,self.base,self.put,lambda u,**k:b"wrong",self.store.get)
        self.assertNotIn("latest.json",self.writes)
    def test_rollback(self):
        self.run_publish()
        self.meta.update(tag="v1.2.1",apk="deephub-1.2.1.apk",versionCode=13)
        with self.assertRaises(ValueError): self.run_publish()

if __name__=="__main__":
    import sys
    if sys.argv[1:]==["--self-test"]: unittest.main(argv=[sys.argv[0]])
    else: main()
