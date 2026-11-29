Create an optimized print functionality for the PON report, designed for A4 paper and minimal space usage.

Technical details:
- Add a "Print Report" button to the ClientTable component.
- Implement a PrintReport component that renders the data in a compact, multi-column layout suitable for A4.
- Include columns for Name, PPPoE, Address, RX Power ONU, and RX Power OLT.
- Group equipment by street as requested.
- Use CSS `@media print` to optimize the layout, hide UI elements, and ensure proper page breaks.
- Ensure the font size and padding are minimal but readable to maximize density.

Components to modify/create:
1. `src/components/noc/PrintReport.tsx`: New component for the printable layout.
2. `src/components/noc/ClientTable.tsx`: Add the print button and logic to trigger the print.
3. `src/routes/index.tsx`: (Optional) If needing a global state for printing, though local state in ClientTable or just triggering window.print() is cleaner.

Steps:
- Create `src/components/noc/PrintReport.tsx` with a compact table layout, grouping by street.
- Add print-specific styles (e.g., hidden navigation, black-and-white optimization).
- Update `ClientTable.tsx` to include a "Gerar Relatório de Impressão" button.
- Use a hidden iframe or a separate window/div that becomes visible during print to handle the rendering.
