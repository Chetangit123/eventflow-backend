const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { successRes } = require("../utils/responseFormatter");

const prepareFolder = (folder, clean = false) => {
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    } else if (clean) {
        fs.readdirSync(folder).forEach((file) => {
            fs.unlinkSync(path.join(folder, file));
        });
    }
};

const mimeToExt = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "text/csv": "csv",
    "application/json": "json",
};

const createMulter = (options = {}) => {
    const {
        folder = "uploads/miscellaneous",
        fileSize = 10 * 1024 * 1024,
        fileTypes = /jpeg|jpg|png|webp|svg|pdf|doc|docx|txt|xls|xlsx|csv|json/,
        cleanFolder = false,
    } = options;

    prepareFolder(folder, cleanFolder);

    const storage = multer.diskStorage({
        destination: (req, file, cb) => cb(null, folder),
        filename: (req, file, cb) => {
            const ext = mimeToExt[file.mimetype] || path.extname(file.originalname).replace(".", "");
            const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
            cb(null, fileName);
        },
    });

    const fileFilter = (req, file, cb) => {
        if (!fileTypes.test(file.mimetype)) {
            return cb(new Error(`Only files of type ${fileTypes.toString()} are allowed`));
        }
        cb(null, true);
    };

    return multer({
        storage,
        fileFilter,
        limits: { fileSize },
    });
};

const uploader = (mode, fieldName, options = {}, maxCountOrFields) => {
    const upload = createMulter(options);

    let middleware;
    if (mode === "single") {
        middleware = upload.single(fieldName);
    } else if (mode === "array") {
        middleware = upload.array(fieldName, maxCountOrFields || 5);
    } else if (mode === "fields") {
        middleware = upload.fields(maxCountOrFields || []);
    } else {
        middleware = upload.any();
    }

    return (req, res, next) => {
        middleware(req, res, (err) => {
            if (err) {
                if (err instanceof multer.MulterError) {
                    if (err.code === "LIMIT_FILE_SIZE") {
                        return successRes(
                            res,
                            400,
                            false,
                            `File too large. Max size is ${options.fileSize / (1024 * 1024)} MB`
                        );
                    }
                    if (err.code === "LIMIT_UNEXPECTED_FILE") {
                        return successRes(res, 400, false, "Unexpected file uploaded.");
                    }
                    return successRes(res, 400, false, err.message);
                }
                return successRes(res, 400, false, err.message);
            }
            next();
        });
    };
};

module.exports = {
    uploader,

    uploadBannerImage: uploader("single", "image", {
        folder: "uploads/eventBanners",
        fileTypes: /jpeg|jpg|png|webp/,
    }),

    uploadEventImages: uploader("array", "images", {
        folder: "uploads/eventImages",
        fileTypes: /jpeg|jpg|png|webp/,
    }, 8),

    uploadUserProfile: uploader("single", "image", {
        folder: "uploads/userAvatar",
        fileTypes: /jpeg|jpg|png|webp/,
    }),

    uploadCategoryIcon: uploader("single", "image", {
        folder: "uploads/categoryIcons",
        fileTypes: /jpeg|jpg|png|webp|svg/,
    }),

    uploadSiteAsset: uploader("single", "image", {
        folder: "uploads/siteAssets",
        fileTypes: /jpeg|jpg|png|webp|svg/,
    }),

    uploadOperationAsset: uploader("single", "file", {
        folder: "uploads/operations",
        fileTypes: /jpeg|jpg|png|webp|svg|pdf|doc|docx|xls|xlsx|csv/,
    }),
};
