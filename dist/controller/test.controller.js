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
Object.defineProperty(exports, "__esModule", { value: true });
exports.TestController = void 0;
// src/controller/test.controller.ts
const core_1 = require("@midwayjs/core");
const document_service_1 = require("../service/document.service");
let TestController = class TestController {
    async syncReminders() {
        try {
            const count = await this.documentService.syncRemindersToDocuments();
            return { success: true, message: `成功同步 ${count} 条reminder记录到documents表` };
        }
        catch (error) {
            return { success: false, message: `同步失败: ${error.message}` };
        }
    }
};
exports.TestController = TestController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", document_service_1.DocumentService)
], TestController.prototype, "documentService", void 0);
__decorate([
    (0, core_1.Get)('/sync'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], TestController.prototype, "syncReminders", null);
exports.TestController = TestController = __decorate([
    (0, core_1.Controller)('/test')
], TestController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidGVzdC5jb250cm9sbGVyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL2NvbnRyb2xsZXIvdGVzdC5jb250cm9sbGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7OztBQUFBLG9DQUFvQztBQUNwQyx5Q0FBeUQ7QUFDekQsa0VBQThEO0FBR3ZELElBQU0sY0FBYyxHQUFwQixNQUFNLGNBQWM7SUFLbkIsQUFBTixLQUFLLENBQUMsYUFBYTtRQUNqQixJQUFJO1lBQ0YsTUFBTSxLQUFLLEdBQUcsTUFBTSxJQUFJLENBQUMsZUFBZSxDQUFDLHdCQUF3QixFQUFFLENBQUM7WUFDcEUsT0FBTyxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsT0FBTyxFQUFFLFFBQVEsS0FBSyx5QkFBeUIsRUFBRSxDQUFDO1NBQzNFO1FBQUMsT0FBTyxLQUFLLEVBQUU7WUFDZCxPQUFPLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsU0FBUyxLQUFLLENBQUMsT0FBTyxFQUFFLEVBQUUsQ0FBQztTQUM5RDtJQUNILENBQUM7Q0FDRixDQUFBO0FBYlksd0NBQWM7QUFFekI7SUFEQyxJQUFBLGFBQU0sR0FBRTs4QkFDUSxrQ0FBZTt1REFBQztBQUczQjtJQURMLElBQUEsVUFBRyxFQUFDLE9BQU8sQ0FBQzs7OzttREFRWjt5QkFaVSxjQUFjO0lBRDFCLElBQUEsaUJBQVUsRUFBQyxPQUFPLENBQUM7R0FDUCxjQUFjLENBYTFCIn0=