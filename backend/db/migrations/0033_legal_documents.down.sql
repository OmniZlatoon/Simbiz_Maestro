-- Revert 0033_legal_documents.
DELETE FROM role_permissions WHERE permission_key = 'legal.manage';
DELETE FROM permissions WHERE key = 'legal.manage';
DROP TABLE IF EXISTS legal_document_versions;
DROP TABLE IF EXISTS legal_documents;
