"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeValuesToMessages = exports.validateMessage = exports.formatMessageForDisplay = exports.extractContentFromPart = void 0;
function extractContentFromPart(part) {
    if (!part)
        return '';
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
                    .map((item) => {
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
exports.extractContentFromPart = extractContentFromPart;
function formatMessageForDisplay(message) {
    if (!message)
        return '';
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
exports.formatMessageForDisplay = formatMessageForDisplay;
function validateMessage(message) {
    if (!message)
        return false;
    if (typeof message === 'object') {
        if (message.content) {
            return true;
        }
    }
    return false;
}
exports.validateMessage = validateMessage;
function normalizeValuesToMessages(values) {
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
exports.normalizeValuesToMessages = normalizeValuesToMessages;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGdNZXNzYWdlcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy91dGlscy9sZ01lc3NhZ2VzLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7OztBQUFBLFNBQWdCLHNCQUFzQixDQUFDLElBQVM7SUFDOUMsSUFBSSxDQUFDLElBQUk7UUFBRSxPQUFPLEVBQUUsQ0FBQztJQUVyQixjQUFjO0lBQ2QsSUFBSSxPQUFPLElBQUksS0FBSyxRQUFRLEVBQUU7UUFDNUIsT0FBTyxJQUFJLENBQUM7S0FDYjtJQUVELElBQUksT0FBTyxJQUFJLEtBQUssUUFBUSxFQUFFO1FBQzVCLG9CQUFvQjtRQUNwQixJQUFJLElBQUksQ0FBQyxPQUFPLEVBQUU7WUFDaEIsSUFBSSxPQUFPLElBQUksQ0FBQyxPQUFPLEtBQUssUUFBUSxFQUFFO2dCQUNwQyxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUM7YUFDckI7WUFDRCxJQUFJLEtBQUssQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxFQUFFO2dCQUMvQixPQUFPLElBQUksQ0FBQyxPQUFPO3FCQUNoQixHQUFHLENBQUMsQ0FBQyxJQUFTLEVBQUUsRUFBRTtvQkFDakIsSUFBSSxJQUFJLENBQUMsSUFBSSxLQUFLLE1BQU0sRUFBRTt3QkFDeEIsT0FBTyxJQUFJLENBQUMsSUFBSSxDQUFDO3FCQUNsQjtvQkFDRCxPQUFPLEVBQUUsQ0FBQztnQkFDWixDQUFDLENBQUM7cUJBQ0QsSUFBSSxDQUFDLEVBQUUsQ0FBQyxDQUFDO2FBQ2I7U0FDRjtRQUVELFlBQVk7UUFDWixJQUFJLElBQUksQ0FBQyxPQUFPLElBQUksSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUU7WUFDeEMsT0FBTyxzQkFBc0IsQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1NBQ3JEO0tBQ0Y7SUFFRCxPQUFPLEVBQUUsQ0FBQztBQUNaLENBQUM7QUFqQ0Qsd0RBaUNDO0FBRUQsU0FBZ0IsdUJBQXVCLENBQUMsT0FBWTtJQUNsRCxJQUFJLENBQUMsT0FBTztRQUFFLE9BQU8sRUFBRSxDQUFDO0lBRXhCLElBQUksT0FBTyxPQUFPLEtBQUssUUFBUSxFQUFFO1FBQy9CLE9BQU8sT0FBTyxDQUFDO0tBQ2hCO0lBRUQsSUFBSSxPQUFPLE9BQU8sS0FBSyxRQUFRLEVBQUU7UUFDL0IsSUFBSSxPQUFPLENBQUMsT0FBTyxFQUFFO1lBQ25CLE9BQU8sc0JBQXNCLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1NBQ2hEO0tBQ0Y7SUFFRCxPQUFPLEVBQUUsQ0FBQztBQUNaLENBQUM7QUFkRCwwREFjQztBQUVELFNBQWdCLGVBQWUsQ0FBQyxPQUFZO0lBQzFDLElBQUksQ0FBQyxPQUFPO1FBQUUsT0FBTyxLQUFLLENBQUM7SUFFM0IsSUFBSSxPQUFPLE9BQU8sS0FBSyxRQUFRLEVBQUU7UUFDL0IsSUFBSSxPQUFPLENBQUMsT0FBTyxFQUFFO1lBQ25CLE9BQU8sSUFBSSxDQUFDO1NBQ2I7S0FDRjtJQUVELE9BQU8sS0FBSyxDQUFDO0FBQ2YsQ0FBQztBQVZELDBDQVVDO0FBRUQsU0FBZ0IseUJBQXlCLENBQUMsTUFBYTtJQUNyRCxPQUFPLE1BQU0sQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLEVBQUU7UUFDeEIsSUFBSSxPQUFPLEtBQUssS0FBSyxRQUFRLEVBQUU7WUFDN0IsT0FBTztnQkFDTCxJQUFJLEVBQUUsTUFBTTtnQkFDWixPQUFPLEVBQUUsS0FBSzthQUNmLENBQUM7U0FDSDtRQUNELElBQUksT0FBTyxLQUFLLEtBQUssUUFBUSxJQUFJLEtBQUssS0FBSyxJQUFJLEVBQUU7WUFDL0MsSUFBSSxLQUFLLENBQUMsSUFBSSxJQUFJLEtBQUssQ0FBQyxPQUFPLEVBQUU7Z0JBQy9CLE9BQU8sS0FBSyxDQUFDO2FBQ2Q7WUFDRCxJQUFJLEtBQUssQ0FBQyxPQUFPLEVBQUU7Z0JBQ2pCLE9BQU87b0JBQ0wsSUFBSSxFQUFFLFdBQVc7b0JBQ2pCLE9BQU8sRUFBRSxLQUFLLENBQUMsT0FBTztpQkFDdkIsQ0FBQzthQUNIO1NBQ0Y7UUFDRCxPQUFPO1lBQ0wsSUFBSSxFQUFFLFdBQVc7WUFDakIsT0FBTyxFQUFFLE1BQU0sQ0FBQyxLQUFLLENBQUM7U0FDdkIsQ0FBQztJQUNKLENBQUMsQ0FBQyxDQUFDO0FBQ0wsQ0FBQztBQXhCRCw4REF3QkMifQ==