import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../utils/api.js";
import { PasswordField, RecoveryCode } from "./AuthGate.jsx";
import "./Auth.css";
import { RecoveryContacts } from "./RecoveryFlows.jsx";
import { AccountStatus } from "./AccountStatus.jsx";

export default function AccountPanel({ user, flush, onLogout, onDeleted }) {
  const [action, setAction] = useState(""),
    [password, setPassword] = useState(""),
    [nextPassword, setNextPassword] = useState(""),
    [recovery, setRecovery] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const actionRef = useRef(null);
  useEffect(() => {
    if (action)
      actionRef.current?.scrollIntoView({
        block: "start",
        behavior: "instant",
      });
  }, [action]);
  function choose(a) {
    setAction(a);
    setPassword("");
    setNextPassword("");
    setError("");
    setNotice("");
    setRecovery("");
  }
  async function act(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delete") {
        if (
          !window.confirm(
            "Excluir definitivamente sua conta, veículo, preferências, viagens, abastecimentos, reports e contribuições? Esta ação não pode ser desfeita.",
          )
        )
          return;
        await apiRequest("/api/auth/account", {
          method: "DELETE",
          body: { currentPassword: password },
        });
        onDeleted();
        return;
      }
      if (action === "password") {
        await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: { currentPassword: password, password: nextPassword },
        });
        setNotice("Senha atualizada. As sessões anteriores foram encerradas.");
      } else if (action === "recovery") {
        const result = await apiRequest("/api/auth/recovery-code", {
          method: "POST",
          body: { currentPassword: password },
        });
        setRecovery(result.recoveryCode);
      }
      setAction("");
      setPassword("");
      setNextPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function exportData() {
    setBusy(true);
    setError("");
    try {
      await flush();
      const data = await apiRequest("/api/data/export");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "abastece-meus-dados.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Arquivo de dados preparado.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    setBusy(true);
    setError("");
    try {
      try {
        await flush();
      } catch (e) {
        if (
          !window.confirm(
            e.message +
              "\n\nSair mesmo assim? Alterações ainda não salvas serão descartadas.",
          )
        )
          return;
      }
      await onLogout();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="panel account-panel">
        <div className="account-identity">
          <div className="account-avatar" aria-hidden="true">
            {user.username.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <p>Nome de usuário</p>
            <h2>{user.username}</h2>
          </div>
        </div>
        <p>
          Seus veículos, preferências, viagens e abastecimentos são armazenados
          no servidor, vinculados à sua conta. Não exigimos CPF, e-mail ou
          telefone.
        </p>
        <div className="account-actions">
          <button
            className="secondary-button"
            onClick={exportData}
            disabled={busy}
          >
            Exportar meus dados
          </button>
          <button className="secondary-button" onClick={leave} disabled={busy}>
            Sair da conta
          </button>
        </div>
      </section>
      <AccountStatus/>
      <section className="panel account-panel">
        <h2>Segurança da conta</h2>
        <div className="account-actions">
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => choose("password")}
          >
            Alterar senha
          </button>
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => choose("recovery")}
          >
            Gerar código de emergência
          </button>
        </div>
        <p>
          O código de emergência é uma alternativa caso você perca o acesso aos
          seus contatos. Um código novo invalida o anterior.
        </p>
        {recovery && (
          <RecoveryCode
            code={recovery}
            label="Concluir"
            onContinue={() => setRecovery("")}
          />
        )}
      </section>
      <section className="panel account-panel">
        <RecoveryContacts />
      </section>

      <section className="panel account-panel">
        <h2>Excluir conta</h2>
        <p>
          Remove a conta, reports, contribuições na comunidade e todos os dados
          vinculados no banco ativo. Backups operacionais, se existirem, seguem
          a política de retenção do operador.
        </p>
        <button
          className="secondary-button account-danger"
          disabled={busy}
          onClick={() => choose("delete")}
        >
          Excluir minha conta
        </button>
      </section>
      {action && (
        <section className="panel account-panel" ref={actionRef}>
          <h2>
            {action === "password"
              ? "Alterar senha"
              : action === "recovery"
                ? "Gerar código de recuperação"
                : "Confirmar exclusão"}
          </h2>
          <form className="auth-form" onSubmit={act}>
            <PasswordField
              id="account-current-password"
              label="Senha atual"
              value={password}
              onChange={setPassword}
            />
            {action === "password" && (
              <PasswordField
                id="account-new-password"
                label="Nova senha"
                value={nextPassword}
                onChange={setNextPassword}
                autoComplete="new-password"
                newPassword
              />
            )}
            <div className="account-actions">
              <button
                className={
                  action === "delete"
                    ? "secondary-button account-danger"
                    : "primary-button"
                }
                disabled={busy}
                type="submit"
              >
                {busy
                  ? "Aguarde…"
                  : action === "delete"
                    ? "Excluir definitivamente"
                    : "Confirmar"}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => choose("")}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <section className="panel" role="status">
          {notice}
        </section>
      )}
    </>
  );
}
