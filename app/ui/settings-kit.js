"use client";

// Building blocks for the chatbot settings pages, so every section looks and behaves the same.

export function Card({ title, description, actions, children, className = "" }) {
    return <section className={"editor-card " + className}>
        <header className="editor-head">
            <div>
                <h3>{title}</h3>
                {description && <p className="hint">{description}</p>}
            </div>
            {actions && <div className="editor-tools">{actions}</div>}
        </header>
        {children && <div className="card-body">{children}</div>}
    </section>;
}

export function Switch({ id, checked, onChange, label, description }) {
    return <div className="switch-row">
        <div>
            <label htmlFor={id}>{label}</label>
            {description && <p className="hint">{description}</p>}
        </div>
        <input id={id} type="checkbox" role="switch" className="switch" checked={Boolean(checked)}
            onChange={event => onChange(event.target.checked)} />
    </div>;
}

export function Counter({ value, max }) {
    const length = value?.length || 0;
    return <span className={"counter" + (length > max * .9 ? " near" : "")}>{length.toLocaleString()} / {max.toLocaleString()}</span>;
}

export const SWATCHES = ["#155a70", "#4657d8", "#7846d6", "#0d9488", "#16a34a", "#e11d48", "#ea580c", "#111827"];
