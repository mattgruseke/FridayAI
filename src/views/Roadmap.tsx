import { ROADMAP } from "@/config/roadmap";
import "./WhatsNew.css";

// Help & support → Roadmap: what's coming (src/config/roadmap.ts). Laid out like What's new.
const Roadmap = () => (
  <div className="whats-new">
    <h1 className="whats-new-title">Roadmap</h1>
    <p className="whats-new-intro">
      What we&apos;re building next. Have an idea or a vote? Send it from Help &amp; support → Share feedback.
    </p>
    {ROADMAP.map((group) => (
      <section key={group.label} className="whats-new-release">
        <h2 className="whats-new-date">{group.label}</h2>
        <p className="whats-new-blurb">{group.blurb}</p>
        <ul className="whats-new-list">
          {group.items.map((item) => (
            <li key={item.title}>
              <strong>{item.title}.</strong> {item.body}
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

export default Roadmap;
