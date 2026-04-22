"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatSessionController = void 0;
const core_1 = require("@midwayjs/core");
const chatSession_service_1 = require("../service/chatSession.service");
let ChatSessionController = class ChatSessionController {
    getUserId() {
        var _a, _b;
        return (((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
            (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id) ||
            this.ctx.ip ||
            'guest');
    }
    async create(body) {
        const userId = this.getUserId();
        const result = await this.chatSessionService.create(userId, body.title, body.tags, body.metadata);
        return { success: true, data: result };
    }
    async list(body) {
        const userId = this.getUserId();
        const page = (body === null || body === void 0 ? void 0 : body.page) || 1;
        const pageSize = (body === null || body === void 0 ? void 0 : body.pageSize) || 20;
        const result = await this.chatSessionService.list(userId, Number(page), Number(pageSize));
        return { success: true, data: result };
    }
    async rename(body) {
        const userId = this.getUserId();
        if (!body.id || !body.title) {
            return { success: false, message: 'id 和 title 不能为空' };
        }
        const result = await this.chatSessionService.rename(userId, body.id, body.title);
        return { success: !!result, data: result };
    }
    async remove(body) {
        const userId = this.getUserId();
        if (!body.id) {
            return { success: false, message: 'id 不能为空' };
        }
        const result = await this.chatSessionService.remove(userId, body.id);
        return { success: result };
    }
};
exports.ChatSessionController = ChatSessionController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", chatSession_service_1.ChatSessionService)
], ChatSessionController.prototype, "chatSessionService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], ChatSessionController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/create'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ChatSessionController.prototype, "create", null);
__decorate([
    (0, core_1.Post)('/list'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ChatSessionController.prototype, "list", null);
__decorate([
    (0, core_1.Post)('/rename'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ChatSessionController.prototype, "rename", null);
__decorate([
    (0, core_1.Post)('/remove'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ChatSessionController.prototype, "remove", null);
exports.ChatSessionController = ChatSessionController = __decorate([
    (0, core_1.Controller)('/chat-session')
], ChatSessionController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY2hhdFNlc3Npb24uY29udHJvbGxlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy9jb250cm9sbGVyL2NoYXRTZXNzaW9uLmNvbnRyb2xsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWdFO0FBQ2hFLHdFQUFvRTtBQUk3RCxJQUFNLHFCQUFxQixHQUEzQixNQUFNLHFCQUFxQjtJQU94QixTQUFTOztRQUNmLE9BQU8sQ0FDTCxDQUFBLE1BQUEsTUFBQyxJQUFJLENBQUMsR0FBVywwQ0FBRSxJQUFJLDBDQUFFLEdBQUc7WUFDNUIsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsQ0FBQztZQUNqRSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUU7WUFDWCxPQUFPLENBQ1IsQ0FBQztJQUNKLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxNQUFNLENBQVMsSUFBeUQ7UUFDNUUsTUFBTSxNQUFNLEdBQUcsSUFBSSxDQUFDLFNBQVMsRUFBRSxDQUFDO1FBQ2hDLE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLGtCQUFrQixDQUFDLE1BQU0sQ0FDakQsTUFBTSxFQUNOLElBQUksQ0FBQyxLQUFLLEVBQ1YsSUFBSSxDQUFDLElBQUksRUFDVCxJQUFJLENBQUMsUUFBUSxDQUNkLENBQUM7UUFDRixPQUFPLEVBQUUsT0FBTyxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsTUFBTSxFQUFFLENBQUM7SUFDekMsQ0FBQztJQUdLLEFBQU4sS0FBSyxDQUFDLElBQUksQ0FBUyxJQUEwQztRQUMzRCxNQUFNLE1BQU0sR0FBRyxJQUFJLENBQUMsU0FBUyxFQUFFLENBQUM7UUFDaEMsTUFBTSxJQUFJLEdBQUcsQ0FBQSxJQUFJLGFBQUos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