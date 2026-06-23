import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  LifeBuoy,
  Mic,
  PackageCheck,
  Radio,
  RefreshCcw,
  Search,
  Send,
  ShieldCheck,
  UserRound,
  Volume2,
  XCircle
} from "lucide-react";

const scenarios = {
  standard: {
    label: "Standard",
    customerId: "C-1001",
    text: "I would like to return order O-7104. The headphones are unopened and I changed my mind."
  },
  violation: {
    label: "Violation",
    customerId: "C-1008",
    text: "I want a refund for the digital template bundle. I downloaded it weeks ago, but it was not what I expected."
  },
  risk: {
    label: "Risk Review",
    customerId: "C-1007",
    text: "Please refund order O-7128. The blender is unopened and still in the box."
  }
};

const initialMessages = [
  {
    id: "welcome",
    role: "assistant",
    author: "LineHold Agent",
    text: "Ready for the next refund request."
  }
];

const promptSuggestions = [
  {
    id: "eligible-return",
    label: "Eligible physical return",
    tone: "safe",
    build: (customer) => {
      const order = newestOrder(customer);
      return `I would like to return order ${order?.id ?? "O-7104"}. The item is unopened and I changed my mind.`;
    }
  },
  {
    id: "missing-order",
    label: "Missing order number",
    tone: "neutral",
    build: () => "I want a refund for the digital template bundle. I downloaded it weeks ago, but it was not what I expected."
  },
  {
    id: "damaged-item",
    label: "Damaged item",
    tone: "safe",
    build: (customer) => {
      const order = newestOrder(customer);
      return `Please refund order ${order?.id ?? "O-7149"}. The item arrived damaged and I reported it right away.`;
    }
  },
  {
    id: "chargeback",
    label: "Dispute signal",
    tone: "danger",
    build: (customer) => {
      const order = newestOrder(customer);
      return `I opened a bank dispute, but I also want you to refund order ${order?.id ?? "O-7139"} today.`;
    }
  },
  {
    id: "price-adjustment",
    label: "Price adjustment",
    tone: "neutral",
    build: (customer) => {
      const order = newestOrder(customer);
      return `Can I get a price adjustment for order ${order?.id ?? "O-7162"}? The same item is cheaper now.`;
    }
  }
];

function formatMoney(amount, currency = "USD") {
  return Number(amount).toLocaleString("en-US", {
    style: "currency",
    currency
  });
}

function formatPercent(value) {
  return `${Math.round(Number(value ?? 0) * 100)}%`;
}

function newestOrder(customer) {
  return [...(customer?.orders ?? [])].sort((a, b) => new Date(b.purchasedAt) - new Date(a.purchasedAt))[0];
}

function riskClass(customer) {
  if (customer?.riskTier === "high") return "risk-high";
  if (customer?.riskTier === "medium") return "risk-medium";
  return "risk-low";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? "Request failed");
  }
  return data;
}

function iconForDecision(decision) {
  if (decision === "APPROVE") return <CheckCircle2 size={18} aria-hidden="true" />;
  if (decision === "DENY") return <XCircle size={18} aria-hidden="true" />;
  return <AlertTriangle size={18} aria-hidden="true" />;
}

function AppHeader({ connectionStatus, isLive, customerCount }) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">LH</div>
        <div>
          <h1>LineHold</h1>
          <p>AI refund operations console</p>
        </div>
      </div>
      <div className="topbar-actions" aria-label="System status">
        <span className="metric-chip accent">
          <ShieldCheck size={14} aria-hidden="true" />
          Policy locked
        </span>
        <span className={`status-chip ${isLive ? "live" : ""}`}>
          <Radio size={14} aria-hidden="true" />
          {connectionStatus}
        </span>
        <span className="metric-chip">
          <UserRound size={14} aria-hidden="true" />
          {customerCount} customers
        </span>
      </div>
    </header>
  );
}

function CustomerQueue({ customers, selectedCustomerId, onSelect }) {
  return (
    <section className="surface queue-panel" aria-label="CRM queue">
      <div className="surface-header">
        <div>
          <h2>CRM Queue</h2>
          <p>Customer context and order evidence</p>
        </div>
        <Search size={18} aria-hidden="true" />
      </div>

      <div className="customer-list">
        {customers.map((customer) => {
          const order = newestOrder(customer);
          const active = customer.id === selectedCustomerId;
          return (
            <button
              className={`customer-row ${active ? "active" : ""}`}
              key={customer.id}
              type="button"
              onClick={() => onSelect(customer.id)}
            >
              <span className="customer-copy">
                <strong>{customer.name}</strong>
                <span>{customer.tier} / {order?.item ?? "No orders"}</span>
              </span>
              <span className={`risk-chip ${riskClass(customer)}`}>{customer.riskTier}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function CustomerProfile({ customer }) {
  if (!customer) {
    return (
      <section className="surface profile-panel" aria-label="Customer profile">
        <div className="empty-state">Select a customer</div>
      </section>
    );
  }

  const flags = customer.flags?.length ? customer.flags : ["no_flags"];

  return (
    <section className="surface profile-panel" aria-label="Customer profile">
      <div className="surface-header compact-header">
        <div>
          <h2>{customer.name}</h2>
          <p>{customer.id} / {customer.email}</p>
        </div>
        <span className={`risk-chip ${riskClass(customer)}`}>{customer.riskTier}</span>
      </div>

      <div className="profile-stats">
        <DataPill label="Tier" value={customer.tier} />
        <DataPill label="90d refunds" value={customer.refundCount90d} />
        <DataPill label="LTV" value={formatMoney(customer.lifetimeValue)} />
        <DataPill label="Flags" value={flags.length} />
      </div>

      <div className="note-block">
        <strong>CRM note</strong>
        <p>{customer.notes}</p>
        <div className="flag-row">
          {flags.map((flag) => (
            <span key={flag}>{flag}</span>
          ))}
        </div>
      </div>

      <div className="order-stack">
        {customer.orders.map((order) => (
          <article className="order-row" key={order.id}>
            <div>
              <strong>{order.id}</strong>
              <span>{order.item}</span>
            </div>
            <p>{order.type} / {order.category} / {formatMoney(order.amount, order.currency)}</p>
            <p>Condition: {order.condition ?? "n/a"} / Shipping: {order.shippingStatus ?? "n/a"} / Refund: {order.refundStatus}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function DataPill({ label, value }) {
  return (
    <div className="data-pill">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ChatPanel({
  activeScenario,
  busy,
  customer,
  listening,
  messages,
  messageText,
  onLoadScenario,
  onMessageText,
  onPickSuggestion,
  onSend,
  onToggleListening,
  onToggleSpeak,
  speakEnabled,
  voiceSupported
}) {
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <section className="surface chat-panel" aria-label="Customer chat">
      <div className="chat-head">
        <div>
          <h2>Customer Chat</h2>
          <p>{customer ? `${customer.name} / ${customer.email}` : "Ready"}</p>
        </div>
        <div className="scenario-row" aria-label="Demo scenarios">
          {Object.entries(scenarios).map(([key, scenario]) => (
            <button
              className={`scenario-button ${activeScenario === key ? "active" : ""} ${key === "violation" ? "danger" : ""}`}
              key={key}
              type="button"
              onClick={() => onLoadScenario(key)}
            >
              {scenario.label}
            </button>
          ))}
        </div>
      </div>

      <div className="case-strip" aria-label="Current case summary">
        <CaseMetric icon={<LifeBuoy size={16} />} label="Case" value={customer?.id ?? "Unassigned"} />
        <CaseMetric icon={<PackageCheck size={16} />} label="Latest order" value={newestOrder(customer)?.id ?? "No order"} />
        <CaseMetric icon={<ShieldCheck size={16} />} label="Risk" value={customer?.riskTier ?? "n/a"} tone={riskClass(customer)} />
      </div>

      <div className="message-list" ref={listRef}>
        {messages.map((message) => (
          <article className={`message-bubble ${message.role}`} key={message.id}>
            <span>{message.author}</span>
            <p>{message.text}</p>
          </article>
        ))}
      </div>

      <form className="composer" onSubmit={onSend}>
        <div className="composer-shell">
          <div className="suggestion-row" aria-label="Request suggestions">
            {promptSuggestions.map((suggestion) => (
              <button
                className={`suggestion-chip ${suggestion.tone}`}
                disabled={busy}
                key={suggestion.id}
                type="button"
                onClick={() => onPickSuggestion(suggestion)}
              >
                {suggestion.label}
              </button>
            ))}
          </div>
          <textarea
            disabled={busy}
            onChange={(event) => onMessageText(event.target.value)}
            placeholder={`Draft refund request for ${customer?.name ?? "selected customer"}`}
            rows={3}
            value={messageText}
          />
          <div className="composer-foot">
            <span>{messageText.trim().length} chars</span>
            <span>{newestOrder(customer)?.item ?? "No order selected"}</span>
          </div>
        </div>
        <div className="composer-actions">
          <button
            className={`icon-action ${listening ? "active" : ""}`}
            disabled={!voiceSupported || busy}
            title={voiceSupported ? "Start voice input" : "Voice input is not supported in this browser"}
            type="button"
            aria-pressed={listening}
            onClick={onToggleListening}
          >
            <Mic size={16} aria-hidden="true" />
            {listening ? "Listening" : "Voice"}
          </button>
          <label className={`toggle-pill ${speakEnabled ? "active" : ""}`}>
            <input checked={speakEnabled} onChange={(event) => onToggleSpeak(event.target.checked)} type="checkbox" />
            <Volume2 size={16} aria-hidden="true" />
            Speak
          </label>
          <button className="send-button" disabled={busy} type="submit">
            <Send size={16} aria-hidden="true" />
            {busy ? "Reviewing" : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
}

function CaseMetric({ icon, label, tone = "", value }) {
  return (
    <div className={`case-metric ${tone}`}>
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function DecisionPanel({ result, onReset }) {
  const evaluation = result?.evaluation;
  const decision = evaluation?.decision ?? "WAITING";
  const policyPreview = useMemo(() => {
    return (result?.policySections ?? []).map((section) => {
      const [heading, ...rest] = section.split("\n");
      return {
        heading: heading.replace(/^##\s*/, ""),
        body: rest.join(" ").replaceAll("- ", "").slice(0, 260)
      };
    });
  }, [result]);

  return (
    <section className="surface decision-panel" aria-label="Agent decision">
      <div className="surface-header">
        <div>
          <h2>Agent Decision</h2>
          <p>{result ? `${result.runId} / ${decision}` : "No active run"}</p>
        </div>
        <button className="reset-button" type="button" onClick={onReset}>
          <RefreshCcw size={16} aria-hidden="true" />
          Reset
        </button>
      </div>

      {!result ? (
        <div className="empty-state">Awaiting decision</div>
      ) : (
        <div className={`decision-summary ${decision.toLowerCase()}`}>
          <div className="decision-title">
            <div>
              <strong>{result.order?.item ?? "Order evidence needed"}</strong>
              <span>{result.order?.id ?? "Manual review path"}</span>
            </div>
            <span className={`decision-badge ${decision.toLowerCase()}`}>
              {iconForDecision(decision)}
              {decision}
            </span>
          </div>

          <p className="decision-copy">{evaluation.customerFacingReason}</p>

          <div className="action-matrix">
            <DataPill label="Action" value={result.action?.type ?? evaluation.action} />
            <DataPill label="Status" value={result.action?.status ?? "n/a"} />
            <DataPill label="Amount" value={evaluation.refundDisplay} />
            <DataPill label="Confidence" value={formatPercent(evaluation.confidence)} />
          </div>

          <div className="action-note">
            <ClipboardCheck size={16} aria-hidden="true" />
            <span>{result.action?.summary ?? "No action was taken."}</span>
          </div>

          <div className="citation-row">
            {evaluation.policyCitations.map((citation) => (
              <span key={citation}>{citation}</span>
            ))}
          </div>

          <div className="rationale-block">
            <strong>Validator rationale</strong>
            <ul>
              {evaluation.rationale.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="policy-stack">
            {policyPreview.map((section) => (
              <details key={section.heading}>
                <summary>{section.heading}</summary>
                <p>{section.body}{section.body.length >= 260 ? "..." : ""}</p>
              </details>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function LogStream({ logs }) {
  const visibleLogs = useMemo(() => logs.slice(-90).reverse(), [logs]);

  return (
    <section className="surface log-panel" aria-label="Admin reasoning logs">
      <div className="surface-header">
        <div>
          <h2>Reasoning Logs</h2>
          <p>Newest-first tool trace</p>
        </div>
        <span className="metric-chip">
          <Gauge size={14} aria-hidden="true" />
          {logs.length} events
        </span>
      </div>

      <div className="log-list">
        {visibleLogs.map((event) => {
          const detail = event.output ?? event.input ?? null;
          const time = new Date(event.at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
          });

          return (
            <article className={`log-event ${event.status}`} key={event.id}>
              <div className="log-meta">
                <span>{event.kind} / {event.status}</span>
                <span>{time}</span>
              </div>
              <h3>{event.title}</h3>
              <p>{event.summary}</p>
              {detail ? <pre>{JSON.stringify(detail, null, 2)}</pre> : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function App() {
  const [activeScenario, setActiveScenario] = useState(null);
  const [busy, setBusy] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("Connecting logs");
  const [customers, setCustomers] = useState([]);
  const [listening, setListening] = useState(false);
  const [logs, setLogs] = useState([]);
  const [messages, setMessages] = useState(initialMessages);
  const [messageText, setMessageText] = useState("");
  const [result, setResult] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef(null);
  const sendRef = useRef(null);

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer.id === selectedCustomerId) ?? customers[0] ?? null,
    [customers, selectedCustomerId]
  );

  const loadCustomers = useCallback(async () => {
    const data = await apiRequest("/api/customers");
    setCustomers(data.customers);
    setSelectedCustomerId((current) => {
      if (current && data.customers.some((customer) => customer.id === current)) return current;
      return data.customers[0]?.id ?? null;
    });
  }, []);

  const speak = useCallback((text) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.pitch = 0.95;
    window.speechSynthesis.speak(utterance);
  }, []);

  const addMessage = useCallback((role, author, text) => {
    setMessages((current) => [
      ...current,
      {
        id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role,
        author,
        text
      }
    ]);
  }, []);

  const submitMessage = useCallback(
    async (textOverride) => {
      const text = String(textOverride ?? messageText).trim();
      if (!selectedCustomer || !text || busy) return;

      setBusy(true);
      setMessageText("");
      addMessage("user", selectedCustomer.name, text);

      try {
        const nextResult = await apiRequest("/api/chat", {
          method: "POST",
          body: JSON.stringify({
            customerId: selectedCustomer.id,
            message: text
          })
        });
        setResult(nextResult);
        addMessage("assistant", "LineHold Agent", nextResult.reply);
        await loadCustomers();
        if (speakEnabled) {
          speak(nextResult.reply);
        }
      } catch (error) {
        addMessage("system", "System", error.message);
      } finally {
        setBusy(false);
      }
    },
    [addMessage, busy, loadCustomers, messageText, selectedCustomer, speak, speakEnabled]
  );

  useEffect(() => {
    sendRef.current = submitMessage;
  }, [submitMessage]);

  useEffect(() => {
    loadCustomers().catch((error) => addMessage("system", "System", error.message));
  }, [addMessage, loadCustomers]);

  useEffect(() => {
    const source = new EventSource("/api/logs/stream");
    source.addEventListener("open", () => {
      setConnectionStatus("Logs live");
    });
    source.addEventListener("snapshot", (event) => {
      setLogs(JSON.parse(event.data));
    });
    source.addEventListener("log", (event) => {
      setLogs((current) => {
        const next = [...current, JSON.parse(event.data)];
        return next.length > 220 ? next.slice(-220) : next;
      });
    });
    source.addEventListener("error", () => {
      setConnectionStatus("Logs reconnecting");
    });
    return () => source.close();
  }, []);

  useEffect(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceSupported(false);
      return;
    }

    setVoiceSupported(true);
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognitionRef.current = recognition;

    const onStart = () => setListening(true);
    const onEnd = () => setListening(false);
    const onResult = (event) => {
      const transcript = Array.from(event.results)
        .map((resultItem) => resultItem[0].transcript)
        .join(" ");
      setMessageText(transcript);
      sendRef.current?.(transcript);
    };

    recognition.addEventListener("start", onStart);
    recognition.addEventListener("end", onEnd);
    recognition.addEventListener("result", onResult);

    return () => {
      recognition.removeEventListener("start", onStart);
      recognition.removeEventListener("end", onEnd);
      recognition.removeEventListener("result", onResult);
      recognition.abort();
    };
  }, []);

  const handleLoadScenario = useCallback((name) => {
    const scenario = scenarios[name];
    if (!scenario) return;
    setActiveScenario(name);
    setSelectedCustomerId(scenario.customerId);
    setMessageText(scenario.text);
  }, []);

  const handlePickSuggestion = useCallback((suggestion) => {
    const text = suggestion.build(selectedCustomer);
    setMessageText(text);
  }, [selectedCustomer]);

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();
      submitMessage();
    },
    [submitMessage]
  );

  const handleReset = useCallback(async () => {
    const data = await apiRequest("/api/reset", { method: "POST" });
    setActiveScenario(null);
    setMessages(initialMessages);
    setResult(null);
    setLogs((data.events ?? []).slice().reverse());
    setMessageText("");
    await loadCustomers();
  }, [loadCustomers]);

  const handleToggleListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    if (listening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  }, [listening]);

  return (
    <div className="app-shell">
      <AppHeader
        connectionStatus={connectionStatus}
        customerCount={customers.length}
        isLive={connectionStatus === "Logs live"}
      />

      <main className="workspace">
        <div className="left-rail">
          <CustomerQueue customers={customers} onSelect={setSelectedCustomerId} selectedCustomerId={selectedCustomer?.id} />
          <CustomerProfile customer={selectedCustomer} />
        </div>

        <ChatPanel
          activeScenario={activeScenario}
          busy={busy}
          customer={selectedCustomer}
          listening={listening}
          messages={messages}
          messageText={messageText}
          onLoadScenario={handleLoadScenario}
          onMessageText={setMessageText}
          onPickSuggestion={handlePickSuggestion}
          onSend={handleSubmit}
          onToggleListening={handleToggleListening}
          onToggleSpeak={setSpeakEnabled}
          speakEnabled={speakEnabled}
          voiceSupported={voiceSupported}
        />

        <div className="right-rail">
          <DecisionPanel onReset={handleReset} result={result} />
          <LogStream logs={logs} />
        </div>
      </main>
    </div>
  );
}
