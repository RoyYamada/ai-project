import * as koa from '@midwayjs/koa';
import { DeepSeekAgentService } from './service/deepSeekAgent.service';
export declare class MainConfiguration {
    app: koa.Application;
    deepSeekAgentService: DeepSeekAgentService;
    onReady(): Promise<void>;
}
