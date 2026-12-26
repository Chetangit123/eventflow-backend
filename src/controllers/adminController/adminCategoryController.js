const Category = require("../../models/Category");
const QueryBuilder = require("../../services/queryBuilder");
const AppError = require("../../utils/AppError");
const catchAsync = require("../../utils/catchAsync");
const { capitalizeWords } = require("../../utils/helper");
const { successRes } = require("../../utils/responseFormatter");
const ENVIRONMENT = require("../../config/env");

const uploadCategoryIcon = catchAsync(async (req, res, next) => {
    const file = req.file;
    if (!file) return next(new AppError("No file uploaded", 400));
    const fileUrl = `${ENVIRONMENT.IMAGE_FILE_PATH}/categoryIcons/${file.filename}`;
    return successRes(res, 201, true, "Icon uploaded successfully", { ...file, url: fileUrl });
});

const createCategory = catchAsync(async (req, res, next) => {
    let { name, description, icon, color, sortOrder, parent, isActive } = req.body;

    name = String(name || "").trim();
    if (!name) {
        return next(new AppError("Category name is required", 400));
    }

    const existingCategory = await Category.findOne({
        name: { $regex: new RegExp(`^${name}$`, "i") },
        isDeleted: false
    });

    if (existingCategory) {
        return next(new AppError("Category with this name already exists", 400));
    }

    const category = await Category.create({
        name: capitalizeWords(name),
        description: description || "",
        icon: icon || null,
        color: color || "#7c3aed",
        sortOrder: Number(sortOrder) || 0,
        parent: parent || null,
        isActive: isActive !== undefined ? Boolean(isActive) : true
    });

    return successRes(res, 201, true, "Event category created successfully", category);
});

const getCategories = catchAsync(async (req, res, next) => {
    const { search, activeOnly } = req.query;
    const filter = {};
    if (activeOnly === "true") {
        filter.isActive = true;
    }

    const qb = new QueryBuilder(Category).filter(filter);
    if (search && search.trim()) {
        qb.search(search.trim(), ["name", "description"]);
    }

    const categories = await qb.sort({ sortOrder: 1, createdAt: -1 }).exec();
    return successRes(res, 200, true, "Event categories retrieved successfully", categories);
});

const getCategory = catchAsync(async (req, res, next) => {
    const { categoryId } = req.query;
    if (!categoryId) return next(new AppError("Category id is required", 400));
    const qb = new QueryBuilder(Category);
    const category = await qb.findOne({ _id: categoryId }).exec();
    if (!category) {
        return next(new AppError("Category not found", 404));
    }
    return successRes(res, 200, true, "Category retrieved successfully", category);
});

const updateCategory = catchAsync(async (req, res, next) => {
    const { categoryId, name, description, icon, color, sortOrder, parent, isActive } = req.body;
    if (!categoryId) return next(new AppError("Category id is required", 400));
    const qb = new QueryBuilder(Category);
    const category = await qb.findOne({ _id: categoryId }).exec();
    if (!category) {
        return next(new AppError("Category not found", 404));
    }

    if (name !== undefined) category.name = capitalizeWords(String(name).trim());
    if (description !== undefined) category.description = description;
    if (icon !== undefined) category.icon = icon;
    if (color !== undefined) category.color = color;
    if (sortOrder !== undefined) category.sortOrder = Number(sortOrder) || 0;
    if (parent !== undefined) category.parent = parent || null;
    if (isActive !== undefined) category.isActive = Boolean(isActive);

    await category.save();
    return successRes(res, 200, true, "Event category updated successfully", category);
});

const deleteCategory = catchAsync(async (req, res, next) => {
    const { categoryId } = req.body;
    if (!categoryId) return next(new AppError("Category id is required", 400));
    const qb = new QueryBuilder(Category);
    const category = await qb.findOne({ _id: categoryId }).exec();
    if (!category) {
        return next(new AppError("Category not found", 404));
    }
    category.isDeleted = true;
    category.deletedAt = Date.now();
    await category.save();
    return successRes(res, 200, true, "Event category deleted successfully", category);
});

module.exports = {
    uploadCategoryIcon,
    createCategory,
    getCategories,
    getCategory,
    updateCategory,
    deleteCategory
};
