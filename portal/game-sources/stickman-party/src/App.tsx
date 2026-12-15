import { useEffect, useState } from "react";
import Home from "./pages/Home";
import LocalGame from "./components/LocalGame";
import OnlineLobby from "./components/OnlineLobby";
import OnlineRoom from "./components/OnlineRoom";

/* There is no server, so pages are selected by the URL hash: #/  #/local  #/online  #/online/ABCDE */
type Route = { name: "home" } | { name: "local" } | { name: "online" } | { name: "room"; code: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "local") return { name: "local" };
  if (parts[0] === "online" && parts[1]) return { name: "room", code: decodeURIComponent(parts[1]).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) };
  if (parts[0] === "online") return { name: "online" };
  return { name: "home" };
}

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const r = parse(hash);
  return (
    <main className={r.name === "home" ? "" : "min-h-dvh"}>
      {r.name === "home" && <Home />}
      {r.name === "local" && <LocalGame />}
      {r.name === "online" && <OnlineLobby />}
      {r.name === "room" && <OnlineRoom key={r.code} code={r.code} />}
    </main>
  );
}
