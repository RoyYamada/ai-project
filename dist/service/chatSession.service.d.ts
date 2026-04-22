import { Repository } from 'typeorm';
import { ChatSession } from '../entity/chatSession';
export declare class ChatSessionService {
    sessionRepo?: Repository<ChatSession>;
    private execWithAutoSync;
    private makeId;
    private buildThreadId;
    create(userId: string, title?: string, tags?: string[], metadata?: any): Promise<ChatSession>;
    list(userId: string, page?: number, pageSize?: number): Promise<{
        list: ChatSession[];
        total: number;
        page: number;
        pageSize: number;
    }>;
    rename(userId: string, id: string, title: string): Promise<ChatSession>;
    setStatus(userId: string, id: string, status: number): Promise<ChatSession>;
    remove(userId: string, id: string): Promise<boolean>;
    getThreadId(userId: string, id: string): Promise<string>;
}
