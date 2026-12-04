import styles from "./TemplateList.module.css";
import { TEMPLATES, type Template } from "./templates";

type Props = {
  onPick(template: Template): void;
  /** Extra class for the list, so it can be laid out in more than one column. */
  className?: string;
};

export function TemplateList({ onPick, className }: Props) {
  return (
    <ul className={`${styles.list} ${className ?? ""}`} role="list" aria-label="Templates">
      {TEMPLATES.map((template) => (
        <li key={template.id}>
          <button type="button" className={styles.item} onClick={() => onPick(template)}>
            <span className={styles.name}>{template.name}</span>
            <span className={styles.summary}>{template.summary}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
