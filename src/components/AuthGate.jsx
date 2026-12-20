import { lazy, Suspense, useEffect, useState } from "react";
import "../App.css";
const App = lazy(() => import("../App.jsx"));
import { apiRequest } from "../utils/api.js";
import { loadPreferences, clearPreferences } from "../utils/storage.js";
import { loadFuelHistory, clearFuelHistory } from "../utils/fuelHistory.js";
import "./Auth.css";
import { RecoveryReset, RecoveryOnboarding } from "./RecoveryFlows.jsx";
import { RestrictedAccount } from "./AccountStatus.jsx";

export function Brand() {
  return (
    <div className="auth-brand" aria-label="Abastece+">
      <span className="auth-brand-mark" aria-hidden="true">
        A+
      </span>
      <span>
        Abastece<span className="auth-accent">+</span>
      </span>
    </div>
  );
}
export function PasswordField({
  id,
  label = "Senha",
  value,
  onChange,
  autoComplete = "current-password",
  newPassword = false,
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={newPassword ? 12 : undefined}
          maxLength={128}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
        >
          {visible ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      {newPassword && <small>Mínimo de 12 caracteres. Prefira uma frase-senha única.</small>}
    </div>
  );
}
function Shell({ children }) {
  return (
    <main className="auth-shell">
      <div className="auth-intro">
        <Brand />
        <div className="auth-intro-copy">
          <h1>
            Seu carro.
            <br />
            Seu controle.
          </h1>
          <p>
            Planeje viagens, acompanhe abastecimentos e cuide da sua autonomia
            em um só lugar.
          </p>
        </div>
        <div className="auth-footnote">
          Sem CPF, telefone ou e-mail obrigatório.
        </div>
      </div>
      <div className="auth-content">{children}</div>
    </main>
  );
}
export function RecoveryCode({ code, onContinue, label = "Continuar" }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback("Código copiado.");
    } catch {
      setFeedback("Selecione e copie o código manualmente.");
    }
  }
  return (
    <div className="recovery-card">
      <h2>Guarde seu código de recuperação</h2>
      <p>
        Ele permite redefinir sua senha mesmo sem acesso ao e-mail ou celular. Guarde-o em um local seguro;
        não o compartilhe. O código anterior deixa de funcionar quando um novo é
        gerado.
      </p>
      <div className="recovery-value">
        <code>{code}</code>
        <button className="secondary-button" type="button" onClick={copy}>
          Copiar
        </button>
      </div>
      {feedback && <p role="status">{feedback}</p>}
      <p className="auth-help">
        Sem um contato confirmado, a senha ou este código serão necessários para recuperar sua conta.
      </p>
      <button className="primary-button" type="button" onClick={onContinue}>
        {label}
      </button>
    </div>
  );
}
function LoginForm({ onAuthenticated }) {
  const [mode, setMode] = useState(()=>new URLSearchParams(window.location.search).has("recuperar")?"reset":"login"),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [notice,setNotice]=useState("");
  const creating = mode !== "login";
  function choose(m) {
    setMode(m);
    setError("");
    setNotice("");
    setPassword("");
    setCode("");
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/auth/" + mode, {
        method: "POST",
        body: {
          username,
          password,
          ...(mode === "recover" ? { recoveryCode: code.trim() } : {}),
        },
      });
      onAuthenticated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if(mode==="reset")return <section className="auth-card"><div className="auth-mobile-brand"><Brand/></div><RecoveryReset onBack={()=>choose("login")} onLegacy={()=>choose("recover")} onSuccess={username=>{choose("login");setUsername(username);setNotice("Senha redefinida! Entre com sua nova senha.");}}/></section>;
  return (
    <section className="auth-card">
      <div className="auth-mobile-brand">
        <Brand />
      </div>
      <h2>
        {mode === "register"
          ? "Crie sua conta"
          : mode === "recover"
            ? "Recupere sua conta"
            : "Bem-vindo ao Abastece+"}
      </h2>
      <p>
        {mode === "register"
          ? "Escolha um usuário e uma senha para guardar os dados do seu veículo."
          : mode === "recover"
            ? "Use o código de emergência que você guardou para criar uma nova senha."
            : "Entre para acessar seus veículos e abastecimentos."}
      </p>
      {notice&&<p className="recovery-notice" role="status">{notice}</p>}
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label htmlFor="auth-username">Nome de usuário</label>
          <input
            id="auth-username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            minLength={3}
            maxLength={32}
            pattern="[a-zA-Z0-9_.\-]{3,32}"
          />
          {creating && (
            <small>3 a 32 caracteres, sem espaços. Pode ser um apelido.</small>
          )}
        </div>
        {mode === "recover" && (
          <div className="auth-field">
            <label htmlFor="auth-recovery">Código de recuperação</label>
            <input
              id="auth-recovery"
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              maxLength={60}
            />
          </div>
        )}
        <PasswordField
          id="auth-password"
          label={mode === "recover" ? "Nova senha" : "Senha"}
          value={password}
          onChange={setPassword}
          autoComplete={creating ? "new-password" : "current-password"}
          newPassword={creating}
        />
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy
            ? "Aguarde…"
            : mode === "register"
              ? "Criar conta"
              : mode === "recover"
                ? "Redefinir senha"
                : "Entrar"}
        </button>
      </form>
      {mode === "login" ? (
        <>
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={() => choose("reset")}
          >
            Esqueci minha senha
          </button>
          <div className="auth-switch">
            Ainda não tem uma conta?{" "}
            <button
              type="button"
              className="auth-link"
              disabled={busy}
              onClick={() => choose("register")}
            >
              Criar conta grátis
            </button>
          </div>
        </>
      ) : (
        <div className="auth-switch">
          Já tem uma conta?{" "}
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={() => choose("login")}
          >
            Voltar para entrar
          </button>
        </div>
      )}
    </section>
  );
}
function ImportForm({ legacy, onImport, onSkip }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="auth-card">
      <h2>Encontramos dados da versão antiga</h2>
      <p>
        Há {legacy.history.length} abastecimento(s) e{" "}
        {legacy.preferences?.selectedVehicle
          ? "um veículo cadastrado"
          : "preferências locais"}{" "}
        neste navegador. Importe somente se esses dados forem seus, pois serão
        associados à conta atual.
      </p>
      <p className="auth-help">
        A cópia antiga só será removida depois que o servidor confirmar a
        importação.
      </p>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="primary-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await onImport();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Importando…" : "Importar meus dados"}
      </button>
      <button className="secondary-button" disabled={busy} onClick={onSkip}>
        Continuar sem importar
      </button>
    </section>
  );
}
function legacyData(user, data) {
  if (data.preferences || data.history.length || data.legacyBreaks?.length) return null;
  try {
    if (localStorage.getItem("abastece-plus:legacy-dismissed:" + user.id))
      return null;
  } catch {
    /* navegador sem armazenamento */
  }
  const preferences = loadPreferences(),
    history = loadFuelHistory();
  return preferences || history.length ? { preferences, history } : null;
}
export default function AuthGate() {
  const [screen, setScreen] = useState({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  function showData(user, data) {
    const legacy = legacyData(user, data);
    setScreen(
      legacy
        ? { kind: "import", user, data, legacy }
        : { kind: "ready", user, data },
    );
  }
  async function loadAccount(user) {
    setScreen({ kind: "loading" });
    try {
      const status=await apiRequest("/api/auth/account-status");
      if(status.restricted){setScreen({kind:"restricted",user,status});return;}
      showData(user, await apiRequest("/api/data"));
    } catch (error) {
      if(error.status===401)setScreen({kind:"login"});else setScreen({ kind: "error", message: error.message });
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const result = await apiRequest("/api/auth/session", {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!result.user) {
          setScreen({ kind: "login" });
          return;
        }
        const status = await apiRequest("/api/auth/account-status",{signal:controller.signal});
        if(controller.signal.aborted)return;
        if(status.restricted){setScreen({kind:"restricted",user:result.user,status});return;}
        const data = await apiRequest("/api/data", {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) showData(result.user, data);
      } catch (e) {
        if (!controller.signal.aborted)
          setScreen(e.status===401?{kind:"login"}:{ kind: "error", message: e.message });
      }
    })();
    return () => controller.abort();
  }, [attempt]);
  const monitored=screen.kind==="ready"||screen.kind==="restricted"||screen.kind==="recovery"||screen.kind==="import";
  const monitoredUserId=screen.user?.id;
  useEffect(()=>{
    if(!monitored||!monitoredUserId)return;
    const controller=new AbortController();
    let checking=false;
    async function check(){
      if(checking||controller.signal.aborted)return;
      checking=true;
      try{
        const session=await apiRequest("/api/auth/session",{signal:controller.signal});
        if(controller.signal.aborted)return;
        if(!session.user||session.user.id!==monitoredUserId){setScreen({kind:"login"});return;}
        const status=await apiRequest("/api/auth/account-status",{signal:controller.signal});
        if(controller.signal.aborted)return;
        if(status.restricted)setScreen({kind:"restricted",user:session.user,status});
        else setScreen(current=>current.kind==="restricted"?{kind:"login"}:current);
      }catch(e){if(!controller.signal.aborted&&e.status===401)setScreen({kind:"login"});}
      finally{checking=false;}
    }
    const timer=setInterval(check,15000);
    window.addEventListener("focus",check);
    window.addEventListener("abastece:session-check",check);
    return()=>{controller.abort();clearInterval(timer);window.removeEventListener("focus",check);window.removeEventListener("abastece:session-check",check);};
  },[monitored,monitoredUserId]);
  function authenticated(result) {
    if(result.accountStatus?.restricted){loadAccount(result.user);return;}
    if (result.recoveryCode)
      setScreen({
        kind: "recovery",
        user: result.user,
        code: result.recoveryCode,
      });
    else loadAccount(result.user);
  }
  async function logout() {
    await apiRequest("/api/auth/logout", { method: "POST" });
    setScreen({ kind: "login" });
  }
  if(screen.kind==="restricted")return <Shell><RestrictedAccount user={screen.user} data={screen.status} onLogout={logout} onDeleted={()=>setScreen({kind:"login"})} onRefresh={()=>loadAccount(screen.user)}/></Shell>;
  if (screen.kind === "ready")
    return (
      <Suspense
        fallback={
          <Shell>
            <section className="auth-card" role="status">
              <h2>Carregando seu painel…</h2>
            </section>
          </Shell>
        }
      >
        <App
          key={screen.user.id}
          user={screen.user}
          initialData={screen.data}
          onLogout={logout}
          onDeleted={() => setScreen({ kind: "login" })}
        />
      </Suspense>
    );
  if (screen.kind === "login")
    return (
      <Shell>
        <LoginForm onAuthenticated={authenticated} />
      </Shell>
    );
  if (screen.kind === "recovery")
    return (
      <Shell>
        <section className="auth-card">
          <RecoveryOnboarding
            code={screen.code}
            onContinue={() => loadAccount(screen.user)}
            BackupCode={RecoveryCode}
          />
        </section>
      </Shell>
    );
  if (screen.kind === "import")
    return (
      <Shell>
        <ImportForm
          legacy={screen.legacy}
          onSkip={() => {
            try {
              localStorage.setItem(
                "abastece-plus:legacy-dismissed:" + screen.user.id,
                "1",
              );
            } catch {
              /* opcional */
            }
            setScreen({ kind: "ready", user: screen.user, data: screen.data });
          }}
          onImport={async () => {
            const data = await apiRequest("/api/data/import", {
              method: "POST",
              body: screen.legacy,
            });
            clearPreferences();
            clearFuelHistory();
            setScreen({ kind: "ready", user: screen.user, data });
          }}
        />
      </Shell>
    );
  if (screen.kind === "error")
    return (
      <Shell>
        <section className="auth-card">
          <h2>Não foi possível carregar a conta</h2>
          <p role="alert">{screen.message}</p>
          <button
            className="primary-button"
            onClick={() => {
              setScreen({ kind: "loading" });
              setAttempt((a) => a + 1);
            }}
          >
            Tentar novamente
          </button>
          <button
            className="secondary-button"
            onClick={() =>
              logout().catch((e) =>
                setScreen({ kind: "error", message: e.message }),
              )
            }
          >
            Encerrar sessão
          </button>
        </section>
      </Shell>
    );
  return (
    <Shell>
      <section className="auth-card" role="status">
        <h2>Carregando sua conta…</h2>
        <span className="auth-spinner" aria-hidden="true" />
      </section>
    </Shell>
  );
}
