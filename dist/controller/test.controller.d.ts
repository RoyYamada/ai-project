import { DocumentService } from '../service/document.service';
export declare class TestController {
    documentService: DocumentService;
    syncReminders(): Promise<{
        success: boolean;
        message: string;
    }>;
}
