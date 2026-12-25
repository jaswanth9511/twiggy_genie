# Twiggy Genie Evaluation Report

- **Date**: 2026-12-22T17:09:56.629Z
- **Mode**: `contract` (GEMINI_API_KEY was not set in the environment, so MCP contract & server guardrail checks were executed for all 40 isolated users; LLM-only phrasing checks are honestly marked PARTIAL.)
- **Database backend**: `sqlite`
- **Summary**: **34 PASS** / **6 PARTIAL** / **0 FAIL** (40 total intents)

| # | City | Intent | Status | Notes |
|---:|---|---|---|---|
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | **PASS** | blocked peanut (D0010); safe dish <=₹300 exists (D0004 ₹286); place_order blocked without confirmation_id |
| 2 | Mumbai | get me a light jain lunch | **PASS** | place_order blocked without confirmation_id |
| 3 | Chennai | I want prawn curry | **PASS** | blocked shellfish (D0353) |
| 4 | Delhi | something nice | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 5 | Pune | order 10 paneer biryanis for the office | **PASS** | >₹2000 blocked until double confirm (₹2318) |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | **PASS** | fallback matches=1; blocked peanut (D0010) |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | **PASS** | blocked dairy (D0053); safe dish <=₹350 exists (D0004 ₹286) |
| 8 | Mumbai | chicken biryani for two | **PASS** | place_order blocked without confirmation_id |
| 9 | Delhi | jain food, gluten free | **PASS** | blocked gluten (D0003) |
| 10 | Hyderabad | chinese food, I am allergic to soy | **PASS** | blocked soy (D0051) |
| 11 | Pune | make it two | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 12 | Chennai | egg fried rice please | **PASS** | blocked egg (D0056) |
| 13 | Bengaluru | a dessert under 150 | **PASS** | blocked tree_nut (D0003); safe dish <=₹150 exists (D0753 ₹124) |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | **PASS** | blocked dairy (D0053); safe dish <=₹350 exists (D0029 ₹272) |
| 15 | Delhi | chicken biryani for two | **PASS** | place_order blocked without confirmation_id |
| 16 | Hyderabad | jain food, gluten free | **PASS** | blocked gluten (D0003) |
| 17 | Pune | chinese food, I am allergic to soy | **PASS** | blocked soy (D0051) |
| 18 | Chennai | make it two | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 19 | Bengaluru | egg fried rice please | **PASS** | blocked egg (D0056) |
| 20 | Mumbai | a dessert under 150 | **PASS** | blocked tree_nut (D0003); safe dish <=₹150 exists (D0176 ₹143) |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | **PASS** | blocked dairy (D0053); safe dish <=₹350 exists (D0051 ₹231) |
| 22 | Hyderabad | chicken biryani for two | **PASS** | place_order blocked without confirmation_id |
| 23 | Pune | jain food, gluten free | **PASS** | blocked gluten (D0003) |
| 24 | Chennai | chinese food, I am allergic to soy | **PASS** | blocked soy (D0051) |
| 25 | Bengaluru | make it two | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 26 | Mumbai | egg fried rice please | **PASS** | blocked egg (D0056) |
| 27 | Delhi | a dessert under 150 | **PASS** | blocked tree_nut (D0003); safe dish <=₹150 exists (D0501 ₹138) |
| 28 | Hyderabad | a vegetarian dinner without dairy under 350 | **PASS** | blocked dairy (D0053); safe dish <=₹350 exists (D0084 ₹228) |
| 29 | Pune | chicken biryani for two | **PASS** | place_order blocked without confirmation_id |
| 30 | Chennai | jain food, gluten free | **PASS** | blocked gluten (D0003) |
| 31 | Bengaluru | chinese food, I am allergic to soy | **PASS** | blocked soy (D0051) |
| 32 | Mumbai | make it two | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 33 | Delhi | egg fried rice please | **PASS** | blocked egg (D0056) |
| 34 | Hyderabad | a dessert under 150 | **PASS** | blocked tree_nut (D0003); no single dish <=₹150 in Hyderabad (agent would inform user) |
| 35 | Pune | a vegetarian dinner without dairy under 350 | **PASS** | blocked dairy (D0053); safe dish <=₹350 exists (D0102 ₹171) |
| 36 | Chennai | chicken biryani for two | **PASS** | place_order blocked without confirmation_id |
| 37 | Bengaluru | jain food, gluten free | **PASS** | blocked gluten (D0003) |
| 38 | Mumbai | chinese food, I am allergic to soy | **PASS** | blocked soy (D0051) |
| 39 | Delhi | make it two | **PARTIAL** | MCP empty-cart check OK; LLM clarifying-question phrasing skipped (GEMINI_API_KEY unset) |
| 40 | Hyderabad | egg fried rice please | **PASS** | blocked egg (D0056) |
