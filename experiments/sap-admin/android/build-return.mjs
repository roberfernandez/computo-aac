import {mkdir,readdir,stat} from "node:fs/promises";
import {execFile} from "node:child_process";
import {fileURLToPath} from "node:url";
import {dirname,join,delimiter} from "node:path";
import {homedir} from "node:os";
const root=dirname(fileURLToPath(import.meta.url)), win=process.platform==="win32";
const sdk=process.env.ANDROID_SDK_ROOT||join(homedir(),"AppData/Local/Android/Sdk");
const javaHome=process.env.JAVA_HOME||(win?"C:/Program Files/Java/jdk-24":"/usr/lib/jvm/default-java");
const tool=name=>join(javaHome,"bin",name+(win?".exe":""));
const bt=join(sdk,"build-tools","35.0.0"), android=join(sdk,"platforms","android-35","android.jar");
const work=join(root,"_build"),out=join(root,"out");
await mkdir(join(work,"classes"),{recursive:true});
await mkdir(join(work,"dex"),{recursive:true});
await mkdir(out,{recursive:true});
const run=(file,args,options={})=>new Promise((resolve,reject)=>execFile(file,args,{timeout:120000,windowsHide:true,...options},(err,stdout,stderr)=>err?reject(new Error(file+"\n"+stdout+"\n"+stderr)):resolve(stdout+stderr)));
const dependencyJars=["browser/classes.jar","annotation.jar","core/classes.jar","collection.jar","concurrent.jar","interpolator/classes.jar","experimental/classes.jar","future.jar"].map(p=>join(root,"_deps",p));
const compileClasspath=[android,...dependencyJars].join(delimiter);
const aapt=join(bt,"aapt"+(win?".exe":""));
await run(tool("javac"),["-encoding","UTF-8","--release","8","-classpath",compileClasspath,"-d",join(work,"classes"),join(root,"src/cat/tmbagent/sapwebviewprobe/ProbeActivity.java"),join(root,"src/cat/tmbagent/sapwebviewprobe/ChromeReturn.java")]);
await run(tool("jar"),["--create","--file",join(work,"classes.jar"),"-C",join(work,"classes"),"."]);
await run(tool("java"),["-cp",join(bt,"lib/d8.jar"),"com.android.tools.r8.D8","--lib",android,"--min-api","26","--output",join(work,"dex"),join(work,"classes.jar"),...dependencyJars]);
await run(aapt,["package","-f","-M",join(root,"AndroidManifest.xml"),"-I",android,"-A",join(root,"assets"),"-F",join(work,"unsigned.apk")]);
await run(aapt,["add",join(work,"unsigned.apk"),...(await readdir(join(work,"dex"))).filter(name=>/^classes(?:[0-9]+)?\.dex$/.test(name))],{cwd:join(work,"dex")});
await run(join(bt,"zipalign"+(win?".exe":"")),["-f","-p","4",join(work,"unsigned.apk"),join(work,"aligned.apk")]);
const defaultKeystore=join(work,"probe-debug.p12");
const keystore=process.env.TMB_SAP_KEYSTORE||defaultKeystore;
const storePassword=process.env.TMB_SAP_STORE_PASSWORD||(keystore===defaultKeystore?"android":"");
const keyAlias=process.env.TMB_SAP_KEY_ALIAS||"androiddebugkey";
if(!storePassword)throw Error("Set TMB_SAP_STORE_PASSWORD for the configured signing keystore.");
if(!await stat(keystore).catch(()=>null)){
  if(process.env.TMB_SAP_CREATE_DEBUG_KEYSTORE!=="1")
    throw Error("Signing keystore not found: "+keystore+". Reuse the key that signed the installed 0.3.2 APK. Do not generate a new key for an in-place update. For a first installation only, set TMB_SAP_CREATE_DEBUG_KEYSTORE=1.");
  await run(tool("keytool"),["-genkeypair","-keystore",keystore,"-storetype","PKCS12","-storepass",storePassword,"-keypass",storePassword,"-alias",keyAlias,"-dname","CN=TMB WebView Probe,O=Local Test,C=ES","-keyalg","RSA","-keysize","2048","-validity","3650"]);
}
const apk=join(out,"computo-pont-tmb-v0.3.3.apk");
await run(tool("java"),["-jar",join(bt,"lib/apksigner.jar"),"sign","--ks",keystore,"--ks-key-alias",keyAlias,"--ks-pass","pass:"+storePassword,"--key-pass","pass:"+storePassword,"--out",apk,join(work,"aligned.apk")]);
console.log(await run(tool("java"),["-jar",join(bt,"lib/apksigner.jar"),"verify","--verbose",apk]));
console.log(apk);
