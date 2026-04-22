import { DeepSeekAgentService } from '../service/deepSeekAgent.service';
import { Context } from '@midwayjs/koa';
export declare class DeepSeekController {
    deepSeekAgentService?: DeepSeekAgentService;
    ctx?: Context;
    query(body: {
        question: string;
        sessionId?: string;
        systemPrompt?: string;
    }): Promise<any>;
    structured(body: {
        question: string;
        sessionId?: string;
    }): Promise<any>;
    threadHistory(body: {
        threadId?: string;
        sessionId?: string;
    }): Promise<any>;
    purgeThread(body: {
        threadId?: string;
        sessionId?: string;
    }): Promise<{
        success: boolean;
        message: string;
        affected?: undefined;
    } | {
        success: boolean;
        affected: Record<string, number>;
        message?: undefined;
    }>;
    purgeAll(): Promise<{
        success: boolean;
        truncated: string[];
    }>;
    /**
     * 流式响应接口，用于实时返回模型生成的内容
     */
    streamQuery(body: {
        question: string;
        sessionId?: string;
        systemPrompt?: string;
    }): Promise<void>;
    test(): Promise<{
        success: boolean;
        message: string;
        serviceAvailable: boolean;
        error?: undefined;
    } | {
        success: boolean;
        message: string;
        error: string;
        serviceAvailable?: undefined;
    }>;
}
