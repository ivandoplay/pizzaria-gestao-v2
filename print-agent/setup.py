"""Configura o agente USB usando DPAPI do usuário Windows."""
import os, re, json, base64, getpass
from pathlib import Path
import win32print, win32crypt
root=Path(__file__).resolve().parents[1]
dest=Path(os.environ["LOCALAPPDATA"])/"PizzaFlow"
dest.mkdir(parents=True,exist_ok=True)
match=re.search(r'const KEY="(sb_publishable_[^"]+)";',(root/"cloud.js").read_text(encoding="utf-8"))
if not match: raise SystemExit("Chave publicável não localizada.")
print("Crie uma conta de agente de impressão em Acessos.")
email=input("Usuário ou e-mail: ").strip().lower()
if "@" not in email:
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,31}",email) or email.endswith(".") or ".." in email: raise SystemExit("Nome de usuário inválido.")
    email += "@login.pizzaflow.example.com"
password=getpass.getpass("Senha: ")
if not email or not password: raise SystemExit("Dados obrigatórios.")
printers=[p[2] for p in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL|win32print.PRINTER_ENUM_CONNECTIONS)]
for i,p in enumerate(printers,1): print(f"{i}. {p}")
n=int(input("Número da impressora: "))
if not 1<=n<=len(printers): raise SystemExit("Impressora inválida.")
protected=win32crypt.CryptProtectData(password.encode("utf-8"),"Pizza Flow USB",None,None,None,0)
config={"PF_SUPABASE_URL":"https://zazwnxzwfnsetkfzbual.supabase.co","PF_SUPABASE_PUBLISHABLE_KEY":match.group(1),"PF_AGENT_EMAIL":email,"PF_PRINTER":printers[n-1],"PF_PRINTER_ENCODING":"cp850","PF_ESC_POS_CODEPAGE":"2","protected_password":base64.b64encode(protected).decode("ascii")}
tmp=dest/"printer.tmp"
tmp.write_text(json.dumps(config,ensure_ascii=False),encoding="utf-8")
tmp.replace(dest/"printer.json")
print("Configuração salva com senha protegida pelo DPAPI.")
