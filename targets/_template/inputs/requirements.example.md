# Example Shop requirements

Example Shop is invented, to show the format. Copy this file to `requirements.md`, replace the
content with your own, then run `npm run inputs:import -- <target>`.

<!--
Format:
- Each requirement starts with "## REQ-001: Title". Text under it is the description.
- "### Acceptance criteria" holds "- AC-001.1: ..." lines. Every requirement needs at least one.
- "### Open questions" holds "- Q-001.1: ..." lines, each with an indented "- Answer:" line.
  An empty answer blocks the import until someone fills it in.
- Write the ids yourself and never reuse or renumber them, so links to them stay correct.
-->

## REQ-001: Search the catalogue

As a shopper, I want to search by product name, so that I can find an item quickly.

### Acceptance criteria

- AC-001.1: Searching for a product name shows only products whose name contains the term.
- AC-001.2: A search that matches nothing shows a message saying there are no results.

### Open questions

- Q-001.1: Does the search ignore upper and lower case?
  - Answer: Yes.

## REQ-002: Sort the product list

As a shopper, I want to sort products by price, so that I can compare them.

### Acceptance criteria

- AC-002.1: Sorting by price from low to high shows prices in rising order.
