const { Schema, model } = require("mongoose");
const slugify = require("slugify");
const softDeletePlugin = require("../utils/softDelete");
const { capitalizeWords } = require("../utils/helper");

const CategorySchema = new Schema(
    {
        name: { type: String, required: true, trim: true },
        slug: { type: String, trim: true, lowercase: true },
        description: { type: String, default: "" },
        icon: { type: String, default: null },
        color: { type: String, default: "#7c3aed" },
        sortOrder: { type: Number, default: 0 },
        parent: { type: Schema.Types.ObjectId, ref: "Category", default: null },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

CategorySchema.pre("save", function (next) {
    if (this.name) {
        this.name = capitalizeWords(this.name);
        if (!this.slug || this.isModified("name")) {
            this.slug = slugify(this.name, { lower: true, strict: true });
        }
    }
    next();
});

softDeletePlugin(CategorySchema);
CategorySchema.index({ name: 1 });
CategorySchema.index({ slug: 1 });

module.exports = model("Category", CategorySchema);
