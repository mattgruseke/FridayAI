import { WHATS_NEW } from "@/config/whatsNew";
import { fromDateString } from "@/config/homeRecords";
import "./WhatsNew.css";

// Help & support → What's new: recent changes, newest first (src/config/whatsNew.ts).
const WhatsNew = () => (
  <div className="whats-new">
    <h1 className="whats-new-title">What&apos;s new</h1>
    {WHATS_NEW.map((release) => (
      <section key={release.date} className="whats-new-release">
        <h2 className="whats-new-date">
          {fromDateString(release.date).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
        </h2>
        <ul className="whats-new-list">
          {release.items.map((item) => (
            <li key={item.title}>
              <strong>{item.title}.</strong> {item.body}
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

export default WhatsNew;
