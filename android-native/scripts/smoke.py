import os,subprocess,sys,time,re,xml.etree.ElementTree as ET
from pathlib import Path
from urllib.request import urlopen
def outage(enabled):urlopen("http://127.0.0.1:"+sys.argv[1]+"/__native/offline?enabled="+str(enabled)).close()
adb=Path(os.environ["LOCALAPPDATA"])/"Android/Sdk/platform-tools/adb.exe"
root=Path(__file__).resolve().parents[1]
def run(*args):return subprocess.check_output([str(adb),"-P","5038","-s",os.environ.get("ANDROID_SERIAL","emulator-5554"),*args],stderr=subprocess.STDOUT).decode("utf-8",errors="replace")
def dump():
 run("shell","uiautomator","dump","/sdcard/socialnet-ui.xml")
 return ET.fromstring(run("shell","cat","/sdcard/socialnet-ui.xml"))
def wait(text):
 for _ in range(15):
  try: tree=dump()
  except (subprocess.CalledProcessError,ET.ParseError): time.sleep(1); continue
  if any(text in n.get("text","") for n in tree.iter("node")):return tree
  time.sleep(1)
 raise RuntimeError("Missing UI: "+text)
def tap(node):
 a=list(map(int,re.findall(r"\d+",node.get("bounds"))))
 run("shell","input","tap",str((a[0]+a[2])//2),str((a[1]+a[3])//2))
def click(text):
 tree=wait(text);tap(next(n for n in tree.iter("node") if n.get("text","").strip()==text))
run("shell","input","keyevent","224")
run("shell","wm","dismiss-keyguard")
run("reverse","tcp:8080","tcp:"+sys.argv[1])
try:
 run("install","-r",str(root/"app/build/outputs/apk/debug/app-debug.apk"))
 run("shell","pm","clear","com.socialnet.mobile")
 run("shell","am","start","-n","com.socialnet.mobile/.MainActivity")
 tree=wait("Войти в socialnet")
 fields=[n for n in tree.iter("node") if n.get("class")=="android.widget.EditText"]
 tap(fields[0]);run("shell","input","text","nativealice@example.com")
 tap(fields[1]);run("shell","input","text","password-nativealice")
 run("shell","input","keyevent","4");click("Войти")
 wait("Ваши беседы");click("nativebob")
 wait("Native fixture message")
 outage(1)
 run("reverse","--remove","tcp:8080")
 tree=dump();tap(next(n for n in tree.iter("node") if n.get("class")=="android.widget.EditText"))
 run("shell","input","text","Hello-from-native");run("shell","input","keyevent","4");click("Отправить")
 wait("В очереди")
 run("shell","am","force-stop","com.socialnet.mobile")
 run("shell","am","start","-n","com.socialnet.mobile/.MainActivity")
 wait("Ваши беседы");click("nativebob");wait("В очереди")
 run("reverse","tcp:8080","tcp:"+sys.argv[1]);outage(0)
 for _ in range(30):
  tree=dump()
  texts=[n.get("text","") for n in tree.iter("node")]
  if "Hello-from-native" in texts and not any("В очереди" in t for t in texts):break
  time.sleep(2)
 else:raise RuntimeError("Outbox did not reconcile")
 fixture=root/"scripts"/"outbox-fixture.txt"
 run("push",str(fixture),"/sdcard/Download/outbox-fixture.txt")
 click("Прикрепить файл")
 tree=dump()
 if not any(n.get("text")=="outbox-fixture.txt" for n in tree.iter("node")):
  tap(next(n for n in tree.iter("node") if n.get("content-desc") in ("Show roots","Показать корни","Открыть меню")))
  click("Downloads")
 click("outbox-fixture.txt")
 # Android 11 DocumentsUI on this headless AVD needs keyboard activation.
 tree=dump()
 if any(n.get("package")=="com.google.android.documentsui" for n in tree.iter("node")):
  run("shell","input","keyevent","61");run("shell","input","keyevent","66")
 wait("Файл выбран")
 click("Отправить")
 wait("outbox-fixture.txt")
 for _ in range(30):
  tree=dump()
  if any(n.get("text")=="outbox-fixture.txt" for n in tree.iter("node")) and not any("В очереди" in n.get("text","") for n in tree.iter("node")):break
  time.sleep(2)
 else:raise RuntimeError("Attachment did not upload")
 click("Назад")
 root.joinpath("artifacts").mkdir(exist_ok=True)
 run("shell","screencap","-p","/sdcard/socialnet-native.png")
 run("pull","/sdcard/socialnet-native.png",str(root/"artifacts/chats.png"))
 click("Настройки");click("Выйти");click("Выйти");wait("Войти в socialnet")
 print("PASS: native login, cached messages, offline enqueue, restart offline, reconnect ACK, document upload, logout")
finally:
 try:run("reverse","--remove","tcp:8080")
 except subprocess.CalledProcessError:pass
