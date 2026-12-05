# Studio V2 — Master Construction Specification

**Status:** Permanent reference and acceptance specification for all remaining
Studio V2 development. When implementation and this specification disagree,
this specification takes precedence.

## 1. Memory Wire Bracelet — Common Structure

- Circular memory wire.
- Two physical end loops.
- An empty opening between the two end loops.
- End loops are integrated into the wire coil.
- Components connect to these loops through the appropriate connectors.
- The memory wire itself has Silver and Gold material variants.

## 2. Memory Wire Construction Categories

### A. Single Hanging / Single Extension

- End 1: memory wire end loop → connector → extension chain → connector →
  hanging charm attachment point.
- End 2: memory wire end loop → connector → lobster clasp.
- The two sides must be represented independently.

### B. Double Hanging / Double Extension

- End 1: memory wire end loop → connector → extension chain → connector →
  hanging charm attachment point.
- End 2: memory wire end loop → connector → lobster clasp → extension chain →
  connector → hanging charm attachment point.
- The clasp connects to the second extension assembly as specified.
- This must be a distinct two-sided physical arrangement, not merely a
  different label on the single-extension layout.

### C. No Hanging / No Extension

- End 1: memory wire end loop → connector → direct hanging charm attachment
  point.
- End 2: memory wire end loop → connector → lobster clasp.
- There must be no extension chain.

## 3. Elastic Thread Bracelet — Common Structure

- Complete, continuous 360-degree circular elastic thread.
- Thread is always transparent.
- No memory-wire end loops.
- No opening or visible endpoints.
- Finishing hardware is positioned at the bottom-middle of the bracelet.
- Elastic Thread uses the same transparent material variant in both Silver and
  Gold base configurations.
- Silver/Gold finish applies only to the relevant metallic hardware variants,
  never to the transparent thread.

### A. Single Hanging / Single Extension

1. Complete circular transparent elastic-thread base.
2. Bottom-middle connector.
3. Extension assembly.
4. Hanging charm attachment point.

### B. No Hanging / No Extension

1. Complete circular transparent elastic-thread base.
2. Bottom-middle connector.
3. Direct hanging charm attachment point.
- There must be no extension chain.

## 4. Ten Separate Inventory-Backed Base Configurations

| Bracelet type | Construction | Finish |
|---|---|---|
| Memory Wire | Single Hanging | Silver |
| Memory Wire | Single Hanging | Gold |
| Memory Wire | Double Hanging | Silver |
| Memory Wire | Double Hanging | Gold |
| Memory Wire | No Hanging | Silver |
| Memory Wire | No Hanging | Gold |
| Elastic Thread | Single Hanging | Silver |
| Elastic Thread | Single Hanging | Gold |
| Elastic Thread | No Hanging | Silver |
| Elastic Thread | No Hanging | Gold |

Each configuration must have its own material-variant BOM and saved physical
assembly configuration.

## 5. Material and Inventory Rules

- Every BOM must reference the actual Admin-managed material variant ID and
  quantity.
- Silver constructions must use the appropriate Silver findings.
- Gold constructions must use the appropriate Gold findings.
- Elastic Thread remains transparent in both finishes.
- Inventory must be consumed and reserved against the exact selected variants.
- Do not use a global colour toggle as a substitute for actual variant
  selection.
- Do not invent SKUs, variant IDs or quantities.

## 6. Customer Customization Rules

- The base construction and its mandatory hardware must remain fixed.
- Customers must be able to independently customize beads and spacers along the
  main bracelet strand, including mixed sizes, colours and variants, and
  rearrange them.
- Charm attachment points must be present in the appropriate construction
  positions. Actual decorative charms must remain customer-selectable optional
  components; do not automatically insert decorative charms unless explicitly
  configured as mandatory.
- Customer customization must never break the saved base assembly or move
  fixed hardware.

## 7. Admin Requirements

Admin must be able to select: Bracelet Type → Construction Category → Finish →
Base Construction.

Admin must configure actual material variants, BOM quantities, component roles,
connection sequences, left/right positions or bottom-middle placement, and
preview the actual saved physical construction.

The saved Admin configuration must drive the customer renderer.

## 8. Permanent Implementation Rule

Use this specification when implementing: Admin variant-BOM editing; physical
assembly nodes and connections; per-variant finish rendering; Double Hanging
arrangements; the ten base configurations; customer visual rendering; cart and
order snapshots; future Studio regression tests.

Whenever implementation and this specification disagree, this specification
takes precedence.

Before declaring any construction complete, verify its actual physical
arrangement against these requirements in the browser.
