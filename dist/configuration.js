"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MainConfiguration = void 0;
const core_1 = require("@midwayjs/core");
const koa = __importStar(require("@midwayjs/koa"));
const validate = __importStar(require("@midwayjs/validate"));
const info = __importStar(require("@midwayjs/info"));
const orm = __importStar(require("@midwayjs/orm"));
const upload = __importStar(require("@midwayjs/upload"));
const path_1 = require("path");
const deepSeekAgent_service_1 = require("./service/deepSeekAgent.service");
let MainConfiguration = class MainConfiguration {
    async onReady() {
        // 初始化 DeepSeekAgentService
        try {
            await this.deepSeekAgentService.init();
            console.log('DeepSeekAgentService initialized successfully in onReady');
        }
        catch (error) {
            console.error('Failed to initialize DeepSeekAgentService in onReady:', error);
        }
        // 自定义CORS中间件，解决跨域问题
        this.app.use(async (ctx, next) => {
            // 设置CORS头部
            ctx.set('Access-Control-Allow-Origin', '*');
            ctx.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            ctx.set("Access-Control-Allow-Headers", "Content-Type,Authorization");
            ctx.set('Access-Control-Expose-Headers', 'Content-Length, Authorization');
            ctx.set('Access-Control-Allow-Credentials', 'true');
            // 处理预检请求
            if (ctx.method == "OPTIONS") {
                ctx.status = 200;
                return;
            }
            // 继续处理请求
            await next();
        });
    }
};
exports.MainConfiguration = MainConfiguration;
__decorate([
    (0, core_1.App)('koa'),
    __metadata("design:type", Object)
], MainConfiguration.prototype, "app", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", deepSeekAgent_service_1.DeepSeekAgentService)
], MainConfiguration.prototype, "deepSeekAgentService", void 0);
exports.MainConfiguration = MainConfiguration = __decorate([
    (0, core_1.Configuration)({
        imports: [
            koa,
            validate,
            orm,
            upload,
            {
                component: info,
                enabledEnvironment: ['local'],
            },
        ],
        importConfigs: [(0, path_1.join)(__dirname, './config')],
    })
], MainConfiguration);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29uZmlndXJhdGlvbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uL3NyYy9jb25maWd1cmF0aW9uLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQTREO0FBQzVELG1EQUFxQztBQUNyQyw2REFBK0M7QUFDL0MscURBQXVDO0FBQ3ZDLG1EQUFxQztBQUNyQyx5REFBMkM7QUFFM0MsK0JBQTRCO0FBQzVCLDJFQUF1RTtBQWNoRSxJQUFNLGlCQUFpQixHQUF2QixNQUFNLGlCQUFpQjtJQU81QixLQUFLLENBQUMsT0FBTztRQUNYLDJCQUEyQjtRQUMzQixJQUFJO1lBQ0YsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDdkMsT0FBTyxDQUFDLEdBQUcsQ0FBQywwREFBMEQsQ0FBQyxDQUFDO1NBQ3pFO1FBQUMsT0FBTyxLQUFLLEVBQUU7WUFDZCxPQUFPLENBQUMsS0FBSyxDQUFDLHVEQUF1RCxFQUFFLEtBQUssQ0FBQyxDQUFDO1NBQy9FO1FBRUQsb0JBQW9CO1FBQ3BCLElBQUksQ0FBQyxHQUFHLENBQUMsR0FBRyxDQUFDLEtBQUssRUFBRSxHQUFRLEVBQUUsSUFBUyxFQUFFLEVBQUU7WUFDekMsV0FBVztZQUNYLEdBQUcsQ0FBQyxHQUFHLENBQUMsNkJBQTZCLEVBQUUsR0FBRyxDQUFDLENBQUM7WUFDNUMsR0FBRyxDQUFDLEdBQUcsQ0FBQyw4QkFBOEIsRUFBRSxpQ0FBaUMsQ0FBQyxDQUFDO1lBQzNFLEdBQUcsQ0FBQyxHQUFHLENBQUMsOEJBQThCLEVBQUMsNEJBQTRCLENBQUMsQ0FBQztZQUNyRSxHQUFHLENBQUMsR0FBRyxDQUFDLCtCQUErQixFQUFFLCtCQUErQixDQUFDLENBQUM7WUFDMUUsR0FBRyxDQUFDLEdBQUcsQ0FBQyxrQ0FBa0MsRUFBRSxNQUFNLENBQUMsQ0FBQztZQUNwRCxTQUFTO1lBQ1QsSUFBRyxHQUFHLENBQUMsTUFBTSxJQUFFLFNBQVMsRUFBQztnQkFDdkIsR0FBRyxDQUFDLE1BQU0sR0FBQyxHQUFHLENBQUM7Z0JBQ2YsT0FBTzthQUNSO1lBRUQsU0FBUztZQUNULE1BQU0sSUFBSSxFQUFFLENBQUM7UUFDZixDQUFDLENBQUMsQ0FBQztJQUNMLENBQUM7Q0FDRixDQUFBO0FBbENZLDhDQUFpQjtBQUU1QjtJQURDLElBQUEsVUFBRyxFQUFDLEtBQUssQ0FBQzs7OENBQ1U7QUFHckI7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDYSw0Q0FBb0I7K0RBQUM7NEJBTGhDLGlCQUFpQjtJQWI3QixJQUFBLG9CQUFhLEVBQUM7UUFDYixPQUFPLEVBQUU7WUFDUCxHQUFHO1lBQ0gsUUFBUTtZQUNSLEdBQUc7WUFDSCxNQUFNO1lBQ047Z0JBQ0UsU0FBUyxFQUFFLElBQUk7Z0JBQ2Ysa0JBQWtCLEVBQUUsQ0FBQyxPQUFPLENBQUM7YUFDOUI7U0FDRjtRQUNELGFBQWEsRUFBRSxDQUFDLElBQUEsV0FBSSxFQUFDLFNBQVMsRUFBRSxVQUFVLENBQUMsQ0FBQztLQUM3QyxDQUFDO0dBQ1csaUJBQWlCLENBa0M3QiJ9