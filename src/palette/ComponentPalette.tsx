import { memo, useState, useSyncExternalStore } from "react";
import { COMPONENT_MIME } from "../board/insert";
import { searchComponents, TIER_LABEL, TIER_ORDER, type ComponentDef } from "./catalog";
import styles from "./ComponentPalette.module.css";
import { previewStore } from "./previews";

type Props = { onInsert(def: ComponentDef): void };

export const ComponentPalette = memo(function ComponentPalette({ onInsert }: Props) {
  useSyncExternalStore(previewStore.subscribe, previewStore.version);
  const [query, setQuery] = useState("");
  const matches = searchComponents(query);

  return (
    <div className={styles.palette}>
      <input
        type="search"
        className="input"
        aria-label="Search components"
        placeholder="Search components"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Keys typed here belong to the search box, not to Excalidraw's tool shortcuts.
        onKeyDown={(e) => e.stopPropagation()}
      />
      <p className={styles.hint}>
        {matches.length === 0
          ? `No components match “${query.trim()}”`
          : "Click to add at the center, or drag onto the board."}
      </p>
      {TIER_ORDER.map((tier) => {
        const defs = matches.filter((def) => def.tier === tier);
        if (defs.length === 0) return null;
        return (
          <section key={tier} className={styles.section} aria-label={TIER_LABEL[tier]}>
            <h3 className="section-label">{TIER_LABEL[tier]}</h3>
            <div className={styles.grid}>
              {defs.map((def) => (
                <Tile key={def.kind} def={def} svg={previewStore.get(def.kind)} onInsert={onInsert} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
});

type TileProps = Props & { def: ComponentDef; svg: string | undefined };

const Tile = memo(function Tile({ def, svg, onInsert }: TileProps) {
  return (
    <button
      type="button"
      className={styles.tile}
      draggable
      aria-label={`Add ${def.label}`}
      onClick={() => onInsert(def)}
      onDragStart={(e) => {
        e.dataTransfer.setData(COMPONENT_MIME, def.kind);
        e.dataTransfer.effectAllowed = "copy";
      }}
    >
      {svg ? (
        // Markup generated locally by exportToSvg from the static catalog.
        <span className={styles.preview} aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <span className={`skeleton ${styles.preview}`} aria-hidden />
      )}
      <span className={styles.caption}>{def.label}</span>
    </button>
  );
});
