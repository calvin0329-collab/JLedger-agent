// Standalone MCP server (stdio): the agent-facing surface.
//
// Exactly 8 tools. MCP does not provide an approve tool: agents may
// file entries into the review inbox and read the ledger, and
// approval happens in the web UI. addTransaction /
// updateTransaction / approve* / recordStatement /
// attachTransactionsToAccount are deliberately not exposed. Note an
// agent that can run local commands can still bypass this surface
// (direct database access); hard isolation needs a separate OS user
// or machine. See docs/standalone.md.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Actions } from "../server/src/actions";
import { callAction, openLedger, submitWithExternalId } from "./core";

const ledger = openLedger();

const server = new McpServer({ name: "jledger", version: "0.1.0" });

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
  };
}

function errorResult(err: unknown) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: err instanceof Error ? err.message : String(err),
      },
    ],
  };
}

const READ_TOOLS = [
  "listPending",
  "listTransactions",
  "searchTransactions",
  "getMonthOverview",
  "getTaxonomy",
  "suggestCategory",
  "getAccountPayables",
] as const;

for (const name of READ_TOOLS) {
  const def = Actions[name];
  server.registerTool(
    name,
    {
      description: def.description,
      inputSchema: (def.request as unknown as z.ZodObject<z.ZodRawShape>).shape,
    },
    async (args: Record<string, unknown>) => {
      try {
        return textResult(await callAction(ledger, name, args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}

server.registerTool(
  "submitForReview",
  {
    description:
      `${Actions.submitForReview.description} ` +
      "Standalone contract: externalId is REQUIRED and must be stable across retries (email id, file hash, or statement row id); the same externalId files exactly once and a repeat returns {duplicate:true}. Entries submitted through this tool always land pending — there is no status field. For expenses, pass category \"Uncategorized\" unless suggestCategory or the user gave a category: an explicit category skips the user's learned classification rules. Income and transfers have no auto-classification and need an explicit category. lineItems may be empty; if present they must sum exactly to amountCents or the submission is rejected — never invent a line to force the sum. A same-type/same-amount entry within 3 days is returned in possibleDuplicates but still filed for the user to judge.",
    inputSchema: {
      externalId: z
        .string()
        .min(1)
        .max(200)
        .describe(
          "Stable dedupe key: email id, file hash, or statement row id. Reuse the same value on retry.",
        ),
      ...(Actions.submitForReview.request as unknown as z.ZodObject<z.ZodRawShape>).shape,
    },
  },
  async (args: Record<string, unknown>) => {
    try {
      const { externalId, ...rest } = args;
      return textResult(
        await submitWithExternalId(ledger, externalId as string, rest),
      );
    } catch (err) {
      return errorResult(err);
    }
  },
);

await server.connect(new StdioServerTransport());
