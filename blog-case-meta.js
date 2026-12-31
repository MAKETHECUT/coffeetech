/**
 * Turns client-editable Rich Text at the top of blog articles
 * into the styled .blog-case-meta grid (no HTML embed required).
 *
 * Preferred CMS shape: H6 section title + H4 (label) + P (value) pairs.
 * Legacy: two label/value tables before the first H5.
 */
(function blogCaseMetaModule() {
  const REV = 2;
  if (window.__blogCaseMetaRev >= REV) return;
  window.__blogCaseMetaRev = REV;

  const LABEL_VALUE_CLASS = {
    client: "blog-case-meta__value--xl",
    "years in the business": "blog-case-meta__value--lg",
    "current setup": "blog-case-meta__value--md-strong",
    "facility scope": "blog-case-meta__value--md-strong",
    "business capacity": "blog-case-meta__value--lg",
    "energy efficiency": "blog-case-meta__value--metric",
  };

  function stripTags(html) {
    const el = document.createElement("div");
    el.innerHTML = html || "";
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function normLabel(text) {
    return stripTags(text).toLowerCase();
  }

  function valueClassForLabel(labelHtml) {
    return LABEL_VALUE_CLASS[normLabel(labelHtml)] || "blog-case-meta__value--md";
  }

  function getTableFigure(el) {
    if (!el) return null;
    if (el.tagName === "FIGURE" && el.querySelector("table")) return el;
    if (el.tagName === "TABLE") return el;
    return null;
  }

  function getTableRows(figureOrTable) {
    const table =
      figureOrTable.tagName === "TABLE"
        ? figureOrTable
        : figureOrTable.querySelector("table");
    if (!table) return [];
    return [...table.querySelectorAll("tr")]
      .map((tr) => {
        const cells = [...tr.querySelectorAll("th, td")];
        if (cells.length < 2) return null;
        return {
          label: cells[0].innerHTML.trim(),
          valueHtml: cells
            .slice(1)
            .map((c) => c.innerHTML.trim())
            .join(" "),
        };
      })
      .filter(Boolean);
  }

  function sectionKeyFromH6(el) {
    const t = stripTags(el?.textContent || "").toLowerCase();
    if (t.includes("overview")) return "overview";
    if (t.includes("metrics")) return "metrics";
    return null;
  }

  function makeCell(labelHtml, valueHtml, valueClass) {
    const cell = document.createElement("div");
    cell.className = "blog-case-meta__cell";
    const label = document.createElement("p");
    label.className = "blog-case-meta__label";
    label.innerHTML = labelHtml;
    const value = document.createElement("p");
    value.className = "blog-case-meta__value " + valueClass;
    value.innerHTML = valueHtml;
    cell.appendChild(label);
    cell.appendChild(value);
    return cell;
  }

  function makeGrid(classExtra) {
    const g = document.createElement("div");
    g.className = "blog-case-meta__grid" + (classExtra ? " " + classExtra : "");
    return g;
  }

  function buildOverviewMeta(rows) {
    const wrap = document.createElement("div");
    wrap.className = "blog-case-meta";
    const chunks = [];
    for (let i = 0; i < rows.length; i += 2) {
      chunks.push(rows.slice(i, i + 2));
    }
    chunks.forEach((pair, idx) => {
      if (idx > 0) {
        const hr = document.createElement("hr");
        hr.className = "blog-case-meta__row-divider";
        wrap.appendChild(hr);
      }
      const grid = makeGrid();
      pair.forEach((row) => {
        grid.appendChild(
          makeCell(row.label, row.valueHtml, valueClassForLabel(row.label)),
        );
      });
      wrap.appendChild(grid);
    });
    return wrap;
  }

  function buildMetricsMeta(rows) {
    const wrap = document.createElement("div");
    wrap.className = "blog-case-meta blog-case-meta--metrics";
    const grid = makeGrid("blog-case-meta__grid--metrics");
    rows.forEach((row) => {
      grid.appendChild(
        makeCell(row.label, row.valueHtml, valueClassForLabel(row.label)),
      );
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function isEditorHeading(el) {
    return el && el.tagName === "H6";
  }

  function isSkippableLeadNode(el) {
    if (!el) return false;
    if (isEditorHeading(el)) return true;
    if (el.tagName === "H4") return true;
    if (el.tagName === "P" && !stripTags(el.innerHTML)) return true;
    if (el.tagName === "P" && stripTags(el.innerHTML) === "\u200d") return true;
    return false;
  }

  function getLeadChildren(root) {
    const firstH5 = root.querySelector(":scope > h5");
    const kids = [...root.children];
    const end = firstH5 ? kids.indexOf(firstH5) : kids.length;
    return { lead: kids.slice(0, end), firstH5 };
  }

  function findLeadFromTables(lead) {
    const tables = lead.filter((c) => getTableFigure(c));
    if (tables.length < 2) return null;
    const startIdx = [...lead].indexOf(tables[0]);
    return {
      overviewRows: getTableRows(tables[0]),
      metricsRows: getTableRows(tables[1]),
      startIdx,
    };
  }

  function findLeadFromBlocks(lead) {
    const pairs = [];
    let startIdx = -1;

    for (let i = 0; i < lead.length; i++) {
      const el = lead[i];
      if (el.tagName === "H6") {
        if (startIdx < 0) startIdx = i;
        continue;
      }
      if (el.tagName === "H4") {
        const next = lead[i + 1];
        if (!next || next.tagName !== "P") continue;
        pairs.push({
          label: el.innerHTML.trim(),
          valueHtml: next.innerHTML.trim(),
        });
        if (startIdx < 0) startIdx = i;
        i += 1;
      }
    }

    if (pairs.length < 6) return null;

    const overviewRows = pairs.slice(0, 4);
    const metricsRows = pairs.slice(4, 6);
    const hasOverviewHeading = lead.some(
      (el) => el.tagName === "H6" && sectionKeyFromH6(el) === "overview",
    );
    const hasMetricsHeading = lead.some(
      (el) => el.tagName === "H6" && sectionKeyFromH6(el) === "metrics",
    );
    if (hasOverviewHeading !== hasMetricsHeading) return null;
    if (hasOverviewHeading) {
      const overviewRowsBySection = [];
      const metricsRowsBySection = [];
      let section = null;
      for (let i = 0; i < lead.length; i++) {
        const el = lead[i];
        if (el.tagName === "H6") {
          section = sectionKeyFromH6(el);
          continue;
        }
        if (el.tagName === "H4") {
          const next = lead[i + 1];
          if (!next || next.tagName !== "P") continue;
          const row = {
            label: el.innerHTML.trim(),
            valueHtml: next.innerHTML.trim(),
          };
          if (section === "overview") overviewRowsBySection.push(row);
          else if (section === "metrics") metricsRowsBySection.push(row);
          i += 1;
        }
      }
      if (
        overviewRowsBySection.length >= 2 &&
        metricsRowsBySection.length >= 1
      ) {
        return {
          overviewRows: overviewRowsBySection,
          metricsRows: metricsRowsBySection,
          startIdx: startIdx >= 0 ? startIdx : 0,
        };
      }
    }

    return { overviewRows, metricsRows, startIdx: startIdx >= 0 ? startIdx : 0 };
  }

  function findLeadMeta(root) {
    if (root.querySelector(".blog-case-meta")) return null;

    const { lead } = getLeadChildren(root);
    if (!lead.length) return null;

    return findLeadFromTables(lead) || findLeadFromBlocks(lead);
  }

  function removeLeadNodes(root, startIdx, endBefore) {
    const kids = [...root.children];
    const end = endBefore ? kids.indexOf(endBefore) : kids.length;
    for (let i = end - 1; i >= startIdx; i--) {
      const node = kids[i];
      if (node === endBefore) continue;
      if (
        isSkippableLeadNode(node) ||
        getTableFigure(node) ||
        (node.tagName === "HR" && i < end)
      ) {
        node.remove();
        continue;
      }
      if (node.tagName === "P") {
        const prev = kids[i - 1];
        if (prev && prev.tagName === "H4") node.remove();
      }
    }
  }

  function transformRichtext(root) {
    if (!root || root.dataset.blogCaseMetaDone === "1") return;
    if (root.querySelector(".blog-case-meta__grid")) {
      const { lead } = getLeadChildren(root);
      const hasSource =
        lead.some((c) => getTableFigure(c)) ||
        lead.some((c) => c.tagName === "H4");
      if (!hasSource) return;
    }

    const leadMeta = findLeadMeta(root);
    if (!leadMeta) return;

    const { overviewRows, metricsRows, startIdx } = leadMeta;
    if (overviewRows.length < 2 || metricsRows.length < 1) return;

    const { firstH5 } = getLeadChildren(root);
    let trimStart = startIdx;
    for (let i = trimStart - 1; i >= 0; i--) {
      if (isSkippableLeadNode(root.children[i])) trimStart = i;
      else break;
    }

    const overview = buildOverviewMeta(overviewRows);
    const metrics = buildMetricsMeta(metricsRows);

    removeLeadNodes(root, trimStart, firstH5);

    if (firstH5) {
      root.insertBefore(metrics, firstH5);
      root.insertBefore(overview, metrics);
    } else {
      root.appendChild(overview);
      root.appendChild(metrics);
    }

    root.dataset.blogCaseMetaDone = "1";
  }

  function initAll() {
    document
      .querySelectorAll(
        ".blog-post-page .blog-content .w-richtext, .blog-content .w-richtext",
      )
      .forEach(transformRichtext);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();