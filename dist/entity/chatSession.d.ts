export declare class ChatSession {
    id?: string;
    userId?: string;
    threadId?: string;
    title?: string;
    status?: number;
    tags?: string[] | null;
    metadata?: any;
    lastMessageAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
}
