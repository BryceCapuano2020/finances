import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { errorMessage } from "../../api.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { finishLink } from "../../lib/plaidFlow.ts";
import { openPlaidLink } from "../../lib/plaidLink.ts";
import { clearLink, readLink } from "../../lib/plaidLinkStash.ts";
import "./connect.css";

const CONNECTIONS = "/#/settings/connections";

export const OauthReturn = () => {
  const [error, setError] = useState("");
  const [lost, setLost] = useState(false);

  useEffect(() => {
    document.title = "Connecting | Ingot";
    const pending = readLink(sessionStorage);
    if (!pending) {
      setLost(true);
      return;
    }
    const leave = () => {
      clearLink(sessionStorage);
      window.location.replace(CONNECTIONS);
    };
    openPlaidLink(
      pending.token,
      {
        onSuccess: (result) =>
          finishLink(result, pending.itemId, pending.addAccounts).then(leave, (e) =>
            setError(errorMessage(e)),
          ),
        onExit: leave,
      },
      window.location.href,
    ).catch((e) => setError(errorMessage(e)));
  }, []);

  return (
    <div className="cx-page">
      <div className="cx-top">
        <span className="cx-ico brand">
          <Wallet size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        Ingot
      </div>
      <section className="cx-card">
        <h1>{lost ? "Link expired" : "Connecting"}</h1>
        <ErrorText message={error} />
        {lost || error ? (
          <div className="actions">
            <a className="btn primary" href={CONNECTIONS}>
              Back to Connections
            </a>
          </div>
        ) : null}
      </section>
    </div>
  );
};
