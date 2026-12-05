export interface ConversationStartInput {
  question: string;
  explicitContext?: string;
  includePageContext?: boolean;
  readPageText: () => Promise<string>;
}

export interface ConversationStart {
  sourceText: string;
  contextText: string;
  usedPageContext: boolean;
}

export async function resolveConversationStart(input: ConversationStartInput): Promise<ConversationStart> {
  const question = input.question.trim();
  const explicitContext = input.explicitContext?.trim() ?? "";
  const pageContext =
    !explicitContext && input.includePageContext ? (await input.readPageText()).trim() : "";
  const contextText = explicitContext || pageContext;

  return {
    sourceText: contextText || question,
    contextText,
    usedPageContext: Boolean(pageContext)
  };
}
