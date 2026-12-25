/** Isolated sanitized contract example. Never a runtime fallback or real-App receipt. */
const value = {
  "contract": "mini-app-p23-read-v4",
  "revision": "p23-session-evidence-r2",
  "batch": {
    "sessionId": "77777777-7777-4777-8777-000000000001",
    "sessionType": "SCAN_BATCH",
    "warehouseId": "77777777-7777-4777-8777-000000000002",
    "sourceTable": "scan_batch",
    "batchNo": null,
    "batchNoStatus": "NOT_RECORDED",
    "sourceType": "ISSUE_DOCUMENT",
    "status": null,
    "statusStatus": "NOT_RECORDED",
    "createdAt": "2026-11-28T02:05:32.000000Z",
    "createdAtSource": "scan_batch.created_at",
    "startedAt": null,
    "endedAt": null,
    "timePolicy": "CREATED_AT_IS_NOT_STARTED_AT_OR_ENDED_AT",
    "session": {
      "start": {
        "value": null,
        "status": "NOT_RECORDED"
      },
      "end": {
        "value": null,
        "status": "NOT_RECORDED"
      },
      "status": {
        "value": null,
        "status": "NOT_RECORDED"
      },
      "source": "scan_batch"
    },
    "actor": {
      "userId": "77777777-7777-4777-8777-000000000003",
      "displayName": null,
      "source": "scan_batch.created_by",
      "role": "BATCH_CREATOR_NOT_EVENT_ACTOR",
      "displayNameStatus": "NOT_PERSISTED_AS_HISTORY_SNAPSHOT"
    },
    "latestEvent": {
      "eventId": "77777777-7777-4777-8777-000000000004",
      "activityId": "SCAN:77777777-7777-4777-8777-000000000004",
      "sessionId": "77777777-7777-4777-8777-000000000001",
      "sourceTable": "scan_events",
      "status": "VALID",
      "eventType": null,
      "acceptanceStatus": "VERIFIED_VALID_CODE_NOT_ACCEPTED",
      "createdAt": "2026-11-28T02:05:32.000000Z",
      "occurredAt": null,
      "scannedAt": "2026-11-28T02:05:30.822033Z",
      "time": "2026-11-28T02:05:32.000000Z",
      "timePolicy": "TIME_ALIAS_IS_CREATED_AT_NOT_FORMAL_START_END_OR_PHYSICAL_SCAN_TIME",
      "displayCode": "QR-UAT-R2-001",
      "rawCode": null,
      "rawCodePolicy": "NOT_EXPOSED_USE_AUTHORIZED_DISPLAY_CODE",
      "codeType": null,
      "quantity": 1,
      "actor": {
        "userId": null,
        "displayName": null,
        "source": null,
        "displayNameStatus": "NOT_RECORDED",
        "fieldSources": {
          "userId": {
            "status": "NOT_RECORDED",
            "source": null
          },
          "displayName": {
            "status": "NOT_RECORDED",
            "source": "scan_events.actor_display_name"
          }
        },
        "role": "EVENT_ACTOR_NOT_BATCH_CREATOR"
      },
      "actorId": null,
      "displayName": null,
      "recorderReference": {
        "userId": "77777777-7777-4777-8777-000000000003",
        "source": "outbound_item_matches.matched_by",
        "role": "SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER",
        "evidenceId": "77777777-7777-4777-8777-000000000005",
        "displayName": null,
        "displayNameStatus": "HISTORICAL_SNAPSHOT_NOT_RECORDED",
        "currentDirectoryName": "Người ghi nhận thử",
        "fieldSources": {
          "currentDirectoryName": {
            "source": "app_user.display_name",
            "subjectUserId": "77777777-7777-4777-8777-000000000003",
            "status": "CURRENT_DIRECTORY_FOR_RECORDED_ID"
          }
        }
      },
      "resolvedReference": {
        "objectId": "77777777-7777-4777-8777-000000000006",
        "objectType": "ITEM",
        "skuId": "77777777-7777-4777-8777-000000000007",
        "skuIdSource": "stock_document_lines.product_id",
        "policy": "PERSISTED_OWNER_LINE_REFERENCE_NOT_EVENT_SKU_CODE_SNAPSHOT"
      },
      "reason": null,
      "serial": null,
      "sku": null,
      "issuedQuantity": null,
      "relatedDocument": {
        "kind": "OUTBOUND",
        "id": "77777777-7777-4777-8777-000000000008",
        "number": "PX-TEST-R2",
        "status": "SCANNING",
        "version": 2,
        "warehouseId": "77777777-7777-4777-8777-000000000002",
        "statusSource": "CURRENT_OWNER_DOCUMENT",
        "relationStatus": "VERIFIED_OWNER_RELATION",
        "readTarget": {
          "method": "GET",
          "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
          "query": {
            "warehouse_id": "77777777-7777-4777-8777-000000000002"
          },
          "ownerPermissionRechecked": true
        },
        "fieldSources": {
          "id": {
            "status": "RECORDED",
            "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
          },
          "number": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
          },
          "status": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_STATUS"
          },
          "version": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_VERSION"
          }
        }
      },
      "fieldSources": {
        "displayCode": {
          "status": "SAFE_PERSISTED_IDENTIFIER",
          "source": "scan_events.raw_code"
        },
        "codeType": {
          "status": "NOT_RECORDED",
          "source": "scan_events.code_type"
        },
        "createdAt": {
          "status": "RECORDED",
          "source": "scan_events.created_at"
        },
        "occurredAt": {
          "status": "NOT_RECORDED",
          "source": "scan_events.occurred_at"
        },
        "scannedAt": {
          "status": "RECORDED",
          "source": "scan_events.scanned_at",
          "semanticRole": "SOURCE_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME"
        },
        "quantity": {
          "status": "RECORDED",
          "source": "outbound_item_matches.quantity"
        },
        "actor": {
          "status": "NOT_RECORDED",
          "source": null
        },
        "status": {
          "status": "RECORDED",
          "source": "scan_events.result_status"
        },
        "recorderReference": {
          "status": "VERIFIED_SOURCE_DOCUMENT_RECORDER_NOT_SCANNER",
          "source": "outbound_item_matches.matched_by"
        },
        "resolvedReference": {
          "status": "VERIFIED_OWNER_RELATION",
          "source": "VERIFIED_EVENT_OWNER_LINE_FKS"
        },
        "serial": {
          "status": "NOT_RECORDED_IN_SOURCE_SCHEMA",
          "source": null
        },
        "sku": {
          "status": "NOT_RECORDED_IN_SOURCE_SCHEMA",
          "source": null
        },
        "reason": {
          "status": "POLICY_WITHHELD_MAY_CONTAIN_PII",
          "source": null
        },
        "eventType": {
          "status": "NOT_RECORDED",
          "source": "scan_events.event_type"
        },
        "relatedDocument": {
          "status": "VERIFIED_OWNER_RELATION",
          "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
        },
        "issuedQuantity": {
          "status": "NOT_APPLICABLE",
          "source": "POSTED_COMPONENT_ITEMS_AND_OWNER_LEDGER"
        }
      },
      "isConfirmationReceipt": false
    },
    "latestEventStatus": "AVAILABLE_RETAINED_EVENTS",
    "businessLinks": [
      {
        "kind": "OUTBOUND",
        "id": "77777777-7777-4777-8777-000000000008",
        "number": "PX-TEST-R2",
        "status": "SCANNING",
        "version": 2,
        "warehouseId": "77777777-7777-4777-8777-000000000002",
        "statusSource": "CURRENT_OWNER_DOCUMENT",
        "relationStatus": "VERIFIED_OWNER_RELATION",
        "readTarget": {
          "method": "GET",
          "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
          "query": {
            "warehouse_id": "77777777-7777-4777-8777-000000000002"
          },
          "ownerPermissionRechecked": true
        },
        "fieldSources": {
          "id": {
            "status": "RECORDED",
            "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
          },
          "number": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
          },
          "status": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_STATUS"
          },
          "version": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_VERSION"
          }
        }
      }
    ],
    "businessLinksStatus": "VERIFIED_OWNER_RELATION",
    "issuedQuantity": null,
    "issuedQuantityStatus": "NO_AUTHORITATIVE_BATCH_POSTING_QUANTITY",
    "isConfirmationReceipt": false,
    "detail": {
      "canOpen": true,
      "url": "/api/v1/mini-app/history/scan-sessions/77777777-7777-4777-8777-000000000001",
      "requiredQuery": {
        "warehouse_id": "77777777-7777-4777-8777-000000000002"
      },
      "ownerPermissionRechecked": true
    },
    "contract": "mini-app-p23-read-v4",
    "revision": "p23-session-evidence-r2",
    "warehouse": {
      "warehouseId": "77777777-7777-4777-8777-000000000002",
      "code": "KHO-TEST-R2",
      "name": "Kho tá»•ng Hoa Nam",
      "nameStatus": "CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT",
      "source": "warehouses"
    },
    "counts": {
      "total": 1,
      "accepted": 0,
      "duplicate": 0,
      "other": 1,
      "statusTotals": {
        "VALID": 1
      },
      "quantity": null,
      "quantityStatus": "NOT_RECORDED_IN_SCAN_EVIDENCE",
      "acceptedStatusValues": [
        "ACCEPTED"
      ],
      "duplicateStatusValues": [
        "DUPLICATE"
      ],
      "explicitRejected": 0,
      "rejected": null,
      "countStatus": "AVAILABLE_RETAINED_EVENTS",
      "statusMapping": {
        "RESOLVED": "RESOLVED_NOT_ACCEPTED",
        "REJECTED": "EXPLICIT_REJECTED_NOT_TOTAL_REJECTED",
        "OTHER": "OTHER_NOT_REJECTED"
      },
      "issuedQuantity": null,
      "issuedQuantityStatus": "NO_AUTHORITATIVE_BATCH_POSTING_QUANTITY",
      "rejectionMappingStatus": "RESOLVED_NOT_ACCEPTED_OTHER_NOT_REJECTED",
      "isConfirmationReceipt": false
    },
    "summary": {
      "verifiedValidCodes": {
        "value": 1,
        "status": "VERIFIED_PERSISTED_RESULTS",
        "unit": "UNIQUE_CODE",
        "source": "ACCEPTED_OR_VALID_WITH_VERIFIED_OWNER_RELATION"
      },
      "explicitRejectedAttempts": {
        "value": 0,
        "status": "RECORDED_RESULTS",
        "unit": "ATTEMPT",
        "source": "EXACT_REJECTED_RESULT_ONLY"
      },
      "duplicateAttempts": {
        "value": 0,
        "status": "RECORDED_RESULTS",
        "unit": "ATTEMPT",
        "source": "EXACT_DUPLICATE_RESULT_ONLY"
      },
      "issuedComponentQuantity": {
        "value": null,
        "status": "NOT_APPLICABLE",
        "unit": "COMPONENT_UNIT",
        "source": "POSTED_ITEMS_MATCH_NEGATIVE_OWNER_LEDGER"
      },
      "scope": "WHOLE_SESSION_AT_ASOF_NOT_PAGE_OR_EVENT_FILTER",
      "asOf": "2026-11-28T08:40:06.197023Z",
      "resolvedIsAccepted": false,
      "otherIsRejected": false
    },
    "relatedDocuments": [
      {
        "kind": "OUTBOUND",
        "id": "77777777-7777-4777-8777-000000000008",
        "number": "PX-TEST-R2",
        "status": "SCANNING",
        "version": 2,
        "warehouseId": "77777777-7777-4777-8777-000000000002",
        "statusSource": "CURRENT_OWNER_DOCUMENT",
        "relationStatus": "VERIFIED_OWNER_RELATION",
        "readTarget": {
          "method": "GET",
          "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
          "query": {
            "warehouse_id": "77777777-7777-4777-8777-000000000002"
          },
          "ownerPermissionRechecked": true
        },
        "fieldSources": {
          "id": {
            "status": "RECORDED",
            "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
          },
          "number": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
          },
          "status": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_STATUS"
          },
          "version": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_VERSION"
          }
        }
      }
    ],
    "relatedDocumentsStatus": "VERIFIED_OWNER_RELATION",
    "primaryDocument": {
      "kind": "OUTBOUND",
      "id": "77777777-7777-4777-8777-000000000008",
      "number": "PX-TEST-R2",
      "status": "SCANNING",
      "version": 2,
      "warehouseId": "77777777-7777-4777-8777-000000000002",
      "statusSource": "CURRENT_OWNER_DOCUMENT",
      "relationStatus": "VERIFIED_OWNER_RELATION",
      "readTarget": {
        "method": "GET",
        "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
        "query": {
          "warehouse_id": "77777777-7777-4777-8777-000000000002"
        },
        "ownerPermissionRechecked": true
      },
      "fieldSources": {
        "id": {
          "status": "RECORDED",
          "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
        },
        "number": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
        },
        "status": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_STATUS"
        },
        "version": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_VERSION"
        }
      }
    },
    "primaryDocumentStatus": "VERIFIED_OWNER_RELATION",
    "scanners": null,
    "recorders": [
      {
        "userId": "77777777-7777-4777-8777-000000000003",
        "source": "outbound_item_matches.matched_by",
        "role": "SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER",
        "evidenceId": "77777777-7777-4777-8777-000000000005",
        "displayName": null,
        "displayNameStatus": "HISTORICAL_SNAPSHOT_NOT_RECORDED",
        "currentDirectoryName": "Người ghi nhận thử",
        "fieldSources": {
          "currentDirectoryName": {
            "source": "app_user.display_name",
            "subjectUserId": "77777777-7777-4777-8777-000000000003",
            "status": "CURRENT_DIRECTORY_FOR_RECORDED_ID"
          }
        }
      }
    ],
    "recordersStatus": "VERIFIED_SOURCE_DOCUMENT_RECORDERS_NOT_SCANNERS",
    "scannersStatus": "NOT_RECORDED",
    "scanActivity": {
      "eventCount": 1,
      "firstScannedAt": null,
      "lastScannedAt": null,
      "status": "RECORDED_SCAN_EVENTS",
      "timestampCoverage": "COMPLETE_RECORDED_SCANNED_AT",
      "physicalScanRangeStatus": "NOT_ESTABLISHED_BY_LEGACY_PRODUCER",
      "recordedSourceTimestampRange": {
        "first": "2026-11-28T02:05:30.822033Z",
        "last": "2026-11-28T02:05:30.822033Z",
        "source": "EVENT_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME"
      },
      "policy": "RECORDED_SCANNED_AT_MAY_BE_TRANSACTION_DEFAULT_NOT_FORMAL_START_END_OR_PHYSICAL_SCAN_TIME"
    },
    "fieldSources": {
      "batchNo": {
        "status": "NOT_RECORDED",
        "source": "scan_batch.batch_no",
        "availabilityReason": "COLUMN_NOT_PRESENT"
      },
      "createdAt": {
        "status": "RECORDED",
        "source": "scan_batch.created_at",
        "availabilityReason": "PERSISTED_VALUE"
      },
      "startedAt": {
        "status": "NOT_RECORDED",
        "source": "scan_batch.started_at",
        "availabilityReason": "COLUMN_NOT_PRESENT"
      },
      "endedAt": {
        "status": "NOT_RECORDED",
        "source": "scan_batch.ended_at",
        "availabilityReason": "COLUMN_NOT_PRESENT"
      },
      "status": {
        "status": "NOT_RECORDED",
        "source": "scan_batch.status",
        "availabilityReason": "COLUMN_NOT_PRESENT"
      },
      "scanners": {
        "status": "NOT_RECORDED",
        "source": "PERSISTED_EVENT_ACTOR_ID_ONLY_NO_RECORDER_OR_AUDIT_FALLBACK"
      },
      "recorders": {
        "status": "VERIFIED_SOURCE_DOCUMENT_RECORDERS_NOT_SCANNERS",
        "source": "VERIFIED_OWNER_SCAN_EVIDENCE_RECORDER"
      },
      "scanActivity": {
        "status": "RECORDED_SCAN_EVENTS",
        "source": "SCOPED_RETAINED_EVENTS_AND_SCANNED_AT_ONLY"
      },
      "primaryDocument": {
        "status": "VERIFIED_OWNER_RELATION",
        "source": "EVENT_OWNER_FK_LINE_DOCUMENT_WAREHOUSE"
      }
    }
  },
  "counts": {
    "total": 1,
    "accepted": 0,
    "duplicate": 0,
    "other": 1,
    "statusTotals": {
      "VALID": 1
    },
    "quantity": null,
    "quantityStatus": "NOT_RECORDED_IN_SCAN_EVIDENCE",
    "acceptedStatusValues": [
      "ACCEPTED"
    ],
    "duplicateStatusValues": [
      "DUPLICATE"
    ],
    "explicitRejected": 0,
    "rejected": null,
    "countStatus": "AVAILABLE_RETAINED_EVENTS",
    "statusMapping": {
      "RESOLVED": "RESOLVED_NOT_ACCEPTED",
      "REJECTED": "EXPLICIT_REJECTED_NOT_TOTAL_REJECTED",
      "OTHER": "OTHER_NOT_REJECTED"
    },
    "issuedQuantity": null,
    "issuedQuantityStatus": "NO_AUTHORITATIVE_BATCH_POSTING_QUANTITY",
    "rejectionMappingStatus": "RESOLVED_NOT_ACCEPTED_OTHER_NOT_REJECTED",
    "isConfirmationReceipt": false
  },
  "summary": {
    "verifiedValidCodes": {
      "value": 1,
      "status": "VERIFIED_PERSISTED_RESULTS",
      "unit": "UNIQUE_CODE",
      "source": "ACCEPTED_OR_VALID_WITH_VERIFIED_OWNER_RELATION"
    },
    "explicitRejectedAttempts": {
      "value": 0,
      "status": "RECORDED_RESULTS",
      "unit": "ATTEMPT",
      "source": "EXACT_REJECTED_RESULT_ONLY"
    },
    "duplicateAttempts": {
      "value": 0,
      "status": "RECORDED_RESULTS",
      "unit": "ATTEMPT",
      "source": "EXACT_DUPLICATE_RESULT_ONLY"
    },
    "issuedComponentQuantity": {
      "value": null,
      "status": "NOT_APPLICABLE",
      "unit": "COMPONENT_UNIT",
      "source": "POSTED_ITEMS_MATCH_NEGATIVE_OWNER_LEDGER"
    },
    "scope": "WHOLE_SESSION_AT_ASOF_NOT_PAGE_OR_EVENT_FILTER",
    "asOf": "2026-11-28T08:40:06.197023Z",
    "resolvedIsAccepted": false,
    "otherIsRejected": false
  },
  "events": [
    {
      "eventId": "77777777-7777-4777-8777-000000000004",
      "activityId": "SCAN:77777777-7777-4777-8777-000000000004",
      "sessionId": "77777777-7777-4777-8777-000000000001",
      "sourceTable": "scan_events",
      "status": "VALID",
      "eventType": null,
      "acceptanceStatus": "VERIFIED_VALID_CODE_NOT_ACCEPTED",
      "createdAt": "2026-11-28T02:05:32.000000Z",
      "occurredAt": null,
      "scannedAt": "2026-11-28T02:05:30.822033Z",
      "time": "2026-11-28T02:05:32.000000Z",
      "timePolicy": "TIME_ALIAS_IS_CREATED_AT_NOT_FORMAL_START_END_OR_PHYSICAL_SCAN_TIME",
      "displayCode": "QR-UAT-R2-001",
      "rawCode": null,
      "rawCodePolicy": "NOT_EXPOSED_USE_AUTHORIZED_DISPLAY_CODE",
      "codeType": null,
      "quantity": 1,
      "actor": {
        "userId": null,
        "displayName": null,
        "source": null,
        "displayNameStatus": "NOT_RECORDED",
        "fieldSources": {
          "userId": {
            "status": "NOT_RECORDED",
            "source": null
          },
          "displayName": {
            "status": "NOT_RECORDED",
            "source": "scan_events.actor_display_name"
          }
        },
        "role": "EVENT_ACTOR_NOT_BATCH_CREATOR"
      },
      "actorId": null,
      "displayName": null,
      "recorderReference": {
        "userId": "77777777-7777-4777-8777-000000000003",
        "source": "outbound_item_matches.matched_by",
        "role": "SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER",
        "evidenceId": "77777777-7777-4777-8777-000000000005",
        "displayName": null,
        "displayNameStatus": "HISTORICAL_SNAPSHOT_NOT_RECORDED",
        "currentDirectoryName": "Người ghi nhận thử",
        "fieldSources": {
          "currentDirectoryName": {
            "source": "app_user.display_name",
            "subjectUserId": "77777777-7777-4777-8777-000000000003",
            "status": "CURRENT_DIRECTORY_FOR_RECORDED_ID"
          }
        }
      },
      "resolvedReference": {
        "objectId": "77777777-7777-4777-8777-000000000006",
        "objectType": "ITEM",
        "skuId": "77777777-7777-4777-8777-000000000007",
        "skuIdSource": "stock_document_lines.product_id",
        "policy": "PERSISTED_OWNER_LINE_REFERENCE_NOT_EVENT_SKU_CODE_SNAPSHOT"
      },
      "reason": null,
      "serial": null,
      "sku": null,
      "issuedQuantity": null,
      "relatedDocument": {
        "kind": "OUTBOUND",
        "id": "77777777-7777-4777-8777-000000000008",
        "number": "PX-TEST-R2",
        "status": "SCANNING",
        "version": 2,
        "warehouseId": "77777777-7777-4777-8777-000000000002",
        "statusSource": "CURRENT_OWNER_DOCUMENT",
        "relationStatus": "VERIFIED_OWNER_RELATION",
        "readTarget": {
          "method": "GET",
          "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
          "query": {
            "warehouse_id": "77777777-7777-4777-8777-000000000002"
          },
          "ownerPermissionRechecked": true
        },
        "fieldSources": {
          "id": {
            "status": "RECORDED",
            "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
          },
          "number": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
          },
          "status": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_STATUS"
          },
          "version": {
            "status": "RECORDED",
            "source": "CURRENT_OWNER_DOCUMENT_VERSION"
          }
        }
      },
      "fieldSources": {
        "displayCode": {
          "status": "SAFE_PERSISTED_IDENTIFIER",
          "source": "scan_events.raw_code"
        },
        "codeType": {
          "status": "NOT_RECORDED",
          "source": "scan_events.code_type"
        },
        "createdAt": {
          "status": "RECORDED",
          "source": "scan_events.created_at"
        },
        "occurredAt": {
          "status": "NOT_RECORDED",
          "source": "scan_events.occurred_at"
        },
        "scannedAt": {
          "status": "RECORDED",
          "source": "scan_events.scanned_at",
          "semanticRole": "SOURCE_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME"
        },
        "quantity": {
          "status": "RECORDED",
          "source": "outbound_item_matches.quantity"
        },
        "actor": {
          "status": "NOT_RECORDED",
          "source": null
        },
        "status": {
          "status": "RECORDED",
          "source": "scan_events.result_status"
        },
        "recorderReference": {
          "status": "VERIFIED_SOURCE_DOCUMENT_RECORDER_NOT_SCANNER",
          "source": "outbound_item_matches.matched_by"
        },
        "resolvedReference": {
          "status": "VERIFIED_OWNER_RELATION",
          "source": "VERIFIED_EVENT_OWNER_LINE_FKS"
        },
        "serial": {
          "status": "NOT_RECORDED_IN_SOURCE_SCHEMA",
          "source": null
        },
        "sku": {
          "status": "NOT_RECORDED_IN_SOURCE_SCHEMA",
          "source": null
        },
        "reason": {
          "status": "POLICY_WITHHELD_MAY_CONTAIN_PII",
          "source": null
        },
        "eventType": {
          "status": "NOT_RECORDED",
          "source": "scan_events.event_type"
        },
        "relatedDocument": {
          "status": "VERIFIED_OWNER_RELATION",
          "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
        },
        "issuedQuantity": {
          "status": "NOT_APPLICABLE",
          "source": "POSTED_COMPONENT_ITEMS_AND_OWNER_LEDGER"
        }
      },
      "isConfirmationReceipt": false
    }
  ],
  "relatedDocuments": [
    {
      "kind": "OUTBOUND",
      "id": "77777777-7777-4777-8777-000000000008",
      "number": "PX-TEST-R2",
      "status": "SCANNING",
      "version": 2,
      "warehouseId": "77777777-7777-4777-8777-000000000002",
      "statusSource": "CURRENT_OWNER_DOCUMENT",
      "relationStatus": "VERIFIED_OWNER_RELATION",
      "readTarget": {
        "method": "GET",
        "path": "/api/v1/mini-app/outbound-documents/77777777-7777-4777-8777-000000000008",
        "query": {
          "warehouse_id": "77777777-7777-4777-8777-000000000002"
        },
        "ownerPermissionRechecked": true
      },
      "fieldSources": {
        "id": {
          "status": "RECORDED",
          "source": "VERIFIED_EVENT_OWNER_LINE_DOCUMENT_FK"
        },
        "number": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_NUMBER"
        },
        "status": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_STATUS"
        },
        "version": {
          "status": "RECORDED",
          "source": "CURRENT_OWNER_DOCUMENT_VERSION"
        }
      }
    }
  ],
  "batchSources": {
    "scan_batch": {
      "status": "INCLUDED",
      "eventSource": "scan_events",
      "eventStatus": "INCLUDED",
      "fields": {
        "source_type": true,
        "source_id": true,
        "created_by": true,
        "created_at": true
      }
    },
    "scan_batches": {
      "status": "INCLUDED",
      "eventSource": "scan_record_events",
      "eventStatus": "INCLUDED",
      "fields": {
        "source_type": true,
        "source_id": true,
        "created_by": true,
        "created_at": true
      }
    }
  },
  "eventProjectionStatus": "PERSISTED_EVIDENCE_WITH_PRIVACY_V4",
  "retentionStatus": "NOT_PUBLISHED",
  "versionStatus": "NO_PERSISTED_BATCH_VERSION",
  "isConfirmationReceipt": false
};
export const p23R2Detail = (): any => JSON.parse(JSON.stringify(value));
