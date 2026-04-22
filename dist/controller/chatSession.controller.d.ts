import { ChatSessionService } from '../service/chatSession.service';
import { Context } from '@midwayjs/koa';
export declare class ChatSessionController {
    chatSessionService: ChatSessionService;
    ctx: Context;
    private getUserId;
    create(body: {
        title?: string;
        tags?: string[];
        metadata?: any;
    }): Promise<{
        success: boolean;
        data: import("../entity/chatSession").ChatSession;
    }>;
    list(body: {
        page?: number;
        pageSize?: number;
    }): Promise<{
        success: boolean;
        data: {
            list: import("../entity/chatSession").ChatSession[];
            total: number;
            page: number;
            pageSize: number;
        };
    }>;
    rename(body: {
        id: string;
        title: string;
    }): Promise<{
        success: boolean;
        message: string;
        data?: undefined;
    } | {
        success: boolean;
        data: import("../entity/chatSession").ChatSession;
        message?: undefined;
    }>;
    remove(body: {
        id: string;
    }): Promise<{
        success: boolean;
        message: string;
    } | {
        success: boolean;
        message?: undefined;
    }>;
}
