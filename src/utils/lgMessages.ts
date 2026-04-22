export function extractContentFromPart(part: any): string {
  if (!part) return '';
  
  // 处理不同类型的内容结构
  if (typeof part === 'string') {
    return part;
  }
  
  if (typeof part === 'object') {
    // 处理 AIMessageChunk
    if (part.content) {
      if (typeof part.content === 'string') {
        return part.content;
      }
      if (Array.isArray(part.content)) {
        return part.content
          .map((item: any) => {
            if (item.type === 'text') {
              return item.text;
            }
            return '';
          })
          .join('');
      }
    }
    
    // 处理其他可能的结构
    if (part.message && part.message.content) {
      return extractContentFromPart(part.message.content);
    }
  }
  
  return '';
}

export function formatMessageForDisplay(message: any): string {
  if (!message) return '';
  
  if (typeof message === 'string') {
    return message;
  }
  
  if (typeof message === 'object') {
    if (message.content) {
      return extractContentFromPart(message.content);
    }
  }
  
  return '';
}

export function validateMessage(message: any): boolean {
  if (!message) return false;
  
  if (typeof message === 'object') {
    if (message.content) {
      return true;
    }
  }
  
  return false;
}

export function normalizeValuesToMessages(values: any[]): any[] {
  return values.map(value => {
    if (typeof value === 'string') {
      return {
        role: 'user',
        content: value
      };
    }
    if (typeof value === 'object' && value !== null) {
      if (value.role && value.content) {
        return value;
      }
      if (value.content) {
        return {
          role: 'assistant',
          content: value.content
        };
      }
    }
    return {
      role: 'assistant',
      content: String(value)
    };
  });
}